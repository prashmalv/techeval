import nodemailer from "nodemailer";
import { createHash, createHmac } from "crypto";

/**
 * One way out for every email the app sends.
 *
 * Azure Communication Services (no-reply sender on an Azure-managed domain) is
 * used when ACS_ENDPOINT and ACS_ACCESS_KEY are set; otherwise SMTP. Every
 * message is copied to MAIL_CC, and replies go to MAIL_REPLY_TO because the
 * sender address is not monitored.
 */

export interface OutgoingMail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Extra CC on top of MAIL_CC. */
  cc?: string[];
}

export interface MailResult {
  ok: boolean;
  error?: string;
  /** ACS operation id, for tracing delivery. */
  id?: string | null;
}

export const MAIL_FROM =
  process.env.MAIL_FROM || process.env.SMTP_FROM || "RLAI TechEval <no-reply@rightleft.ai>";

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,;]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function ccFor(mail: OutgoingMail): string[] {
  const to = mail.to.toLowerCase();
  const seen = new Set<string>();
  return [...list(process.env.MAIL_CC), ...(mail.cc ?? [])].filter((a) => {
    const key = a.toLowerCase();
    if (key === to || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function bareAddress(from: string): { address: string; name?: string } {
  const m = from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || undefined, address: m[2].trim() } : { address: from.trim() };
}

// ─── ACS ─────────────────────────────────────────────────────────────────────

async function acsRequest(method: "GET" | "POST", url: string, body = ""): Promise<Response> {
  const key = process.env.ACS_ACCESS_KEY!;
  const u = new URL(url);
  const contentHash = createHash("sha256").update(body, "utf8").digest("base64");
  const date = new Date().toUTCString();
  const stringToSign = `${method}\n${u.pathname}${u.search}\n${date};${u.host};${contentHash}`;
  const signature = createHmac("sha256", Buffer.from(key, "base64"))
    .update(stringToSign, "utf8")
    .digest("base64");

  return fetch(u, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-ms-date": date,
      "x-ms-content-sha256": contentHash,
      Authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${signature}`,
    },
    ...(body ? { body } : {}),
  });
}

/**
 * ACS throttles per minute (an Azure-managed domain allows only a handful of
 * sends a minute). A 429 is waited out and retried rather than surfaced, so a
 * recruiter resending to a batch sees the batch go out, just more slowly.
 */
const MAX_THROTTLE_RETRIES = 4;

async function sendWithRetry(endpoint: string, body: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await acsRequest("POST", `${endpoint}/emails:send?api-version=2023-03-31`, body);
    if (res.status !== 429 || attempt >= MAX_THROTTLE_RETRIES) return res;
    const retryAfter = Number(res.headers.get("retry-after"));
    // ACS often says "retry after 0 seconds" while the minute window is still full.
    const waitMs = Math.max(Number.isFinite(retryAfter) ? retryAfter * 1000 : 0, 15_000 * (attempt + 1));
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

async function sendViaAcs(mail: OutgoingMail): Promise<MailResult> {
  const endpoint = process.env.ACS_ENDPOINT!.replace(/\/$/, "");
  const sender = bareAddress(MAIL_FROM);
  const replyTo = list(process.env.MAIL_REPLY_TO);

  const res = await sendWithRetry(endpoint, JSON.stringify({
      senderAddress: sender.address,
      content: { subject: mail.subject, plainText: mail.text, html: mail.html },
      recipients: {
        to: [{ address: mail.to }],
        cc: ccFor(mail).map((address) => ({ address })),
      },
      ...(replyTo.length ? { replyTo: replyTo.map((address) => ({ address })) } : {}),
    }));

  if (!res.ok) {
    return { ok: false, error: `ACS ${res.status}: ${(await res.text()).slice(0, 300)}` };
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string };
  const id = json.id ?? null;

  // 202 means accepted, not delivered. A quick look catches immediate rejections
  // (bad address, suppressed recipient) so the recruiter sees them in the invite log.
  if (id) {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const status = await acsRequest("GET", `${endpoint}/emails/operations/${id}?api-version=2023-03-31`)
        .then((r) => r.json())
        .catch(() => null);
      if (status?.status === "Succeeded") break;
      if (status?.status === "Failed" || status?.status === "Canceled") {
        return { ok: false, id, error: status?.error?.message ?? `Delivery ${status.status}` };
      }
    }
  }

  return { ok: true, id };
}

// ─── SMTP ────────────────────────────────────────────────────────────────────

async function sendViaSmtp(mail: OutgoingMail): Promise<MailResult> {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "587"),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const cc = ccFor(mail);
  await transporter.sendMail({
    from: MAIL_FROM,
    to: mail.to,
    cc: cc.length ? cc : undefined,
    replyTo: process.env.MAIL_REPLY_TO || undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
  return { ok: true };
}

/** Sends one email. Never throws — the outcome is returned for logging. */
export async function sendMail(mail: OutgoingMail): Promise<MailResult> {
  try {
    if (process.env.ACS_ENDPOINT && process.env.ACS_ACCESS_KEY) return await sendViaAcs(mail);
    return await sendViaSmtp(mail);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unknown mail error" };
  }
}
