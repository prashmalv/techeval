import nodemailer from "nodemailer";
import { format } from "date-fns";

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "587"),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

const FROM = process.env.SMTP_FROM || "RLAI Talent <no-reply@rightleft.ai>";

function shell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Inter, Arial, sans-serif; color: #1e293b; background: #f8fafc; margin: 0; padding: 24px 0; }
    .container { max-width: 620px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #1e1b4b 0%, #312e81 100%); color: #fff; padding: 28px 36px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 28px 36px; font-size: 14px; line-height: 1.65; }
    .meta { background: #f0f4ff; border-left: 4px solid #4f46e5; border-radius: 8px; padding: 16px 18px; margin: 20px 0; }
    .meta div { margin: 4px 0; font-size: 13px; }
    .cta { display: inline-block; background: #4f46e5; color: #fff !important; padding: 13px 30px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; margin: 8px 0 4px; }
    .checklist { margin: 18px 0; padding-left: 20px; font-size: 13px; color: #475569; }
    .checklist li { margin: 5px 0; }
    .note { font-size: 12px; color: #94a3b8; margin-top: 20px; }
    .footer { background: #f8fafc; padding: 18px 36px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header"><h1>${title}</h1></div>
    <div class="content">${body}</div>
    <div class="footer">RLAI TechEval · rightleft.ai · This is an automated message</div>
  </div>
</body>
</html>`;
}

export interface InterviewInviteParams {
  to: string;
  candidateName: string;
  orgName: string;
  jobTitle: string;
  roundName: string;
  durationMinutes: number;
  roundType?: "AI_INTERVIEW" | "WRITTEN";
  questionCount?: number;
  scheduledAt: Date;
  expiresAt: Date;
  joinUrl: string;
  /** Rounds that follow this one on the same link, in order. */
  laterRounds?: {
    name: string;
    type: "AI_INTERVIEW" | "WRITTEN";
    durationMinutes: number;
    questionCount: number;
  }[];
}

export interface SendResult {
  ok: boolean;
  subject: string;
  error?: string;
}

/** Escapes a value interpolated into email HTML. Names come from recruiter input. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function portalUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "").replace(/\/$/, "");
  return `${base}/login?callbackUrl=${encodeURIComponent("/candidate/dashboard")}`;
}

/**
 * Sends the candidate their interview link.
 *
 * Never throws — delivery outcome is returned so the caller can write an
 * InviteLog row either way and show the recruiter what happened.
 */
export async function sendInterviewInvite(
  params: InterviewInviteParams
): Promise<SendResult> {
  const written = params.roundType === "WRITTEN";
  const later = params.laterRounds ?? [];
  const multi = later.length > 0;
  const subject = multi
    ? `${params.orgName}: Your interview rounds for ${params.jobTitle}`
    : `${params.orgName}: Your ${params.roundName} for ${params.jobTitle}`;
  const allRounds = [
    {
      name: params.roundName,
      type: params.roundType ?? "AI_INTERVIEW",
      durationMinutes: params.durationMinutes,
      questionCount: params.questionCount ?? 3,
    },
    ...later,
  ];
  const describe = (r: (typeof allRounds)[number]) =>
    r.type === "WRITTEN"
      ? `written case study — ${r.questionCount} question(s), ${r.durationMinutes} minutes`
      : `AI voice interview — about ${r.durationMinutes} minutes, camera and microphone on`;
  const hasWritten = allRounds.some((r) => r.type === "WRITTEN");
  const hasVoice = allRounds.some((r) => r.type === "AI_INTERVIEW");
  const portal = portalUrl();
  const when = format(params.scheduledAt, "EEEE, d MMMM yyyy 'at' h:mm a");
  const until = format(params.expiresAt, "d MMM yyyy, h:mm a");

  const multiChecklist = `
      ${hasVoice ? `<li>For the AI interview: use a laptop with Chrome, Edge or Safari, allow camera and microphone, and sit alone in a quiet, well-lit room. A photo is taken at the start to confirm your identity; another person on camera or another voice prompting you is flagged.</li>` : ""}
      ${hasWritten ? `<li>For the written round: type, paste from your own draft, or upload a PDF/Word file. Using ChatGPT or any other AI tool is not allowed — answers are analysed for AI-generated content and this affects your score.</li>` : ""}
      <li>Keep about ${allRounds.reduce((m, r) => m + r.durationMinutes, 0) + 10} minutes free to finish all rounds in one sitting.</li>`;

  const checklist = multi
    ? multiChecklist
    : written
    ? `
      <li>You will get ${params.questionCount ?? 3} case-study question(s) based on the role and your experience, and ${params.durationMinutes} minutes to answer once you start.</li>
      <li>Type your answers, paste them from your own draft, or upload a PDF/Word document.</li>
      <li>Use of ChatGPT, Copilot or any other AI tool to write your answers is not allowed. Every submission is analysed for AI-generated content, and that analysis affects your score.</li>
      <li>Write from your own experience — specific, honest answers beat polished generic ones.</li>`
    : `
      <li>Use a laptop or desktop with Chrome, Edge or Safari.</li>
      <li>Allow camera and microphone access when prompted — both are required.</li>
      <li>Sit in a quiet, well-lit room where you are alone and clearly visible.</li>
      <li>The session is recorded and monitored. Another person on camera, another voice, or switching tabs will be flagged in your report.</li>
      <li>Speak your answers naturally — the interviewer will ask follow-up questions.</li>`;

  const body = `
    <p>Hi ${esc(params.candidateName)},</p>
    <p>You have been invited to ${multi ? `${allRounds.length} assessment rounds` : written ? "a written case-study round" : "an AI-led interview"} for the <strong>${esc(params.jobTitle)}</strong> role at ${esc(params.orgName)}.</p>
    ${
      multi
        ? `<p>All rounds use the single link below. When you finish one round, the next one opens automatically.</p>
    <ol class="checklist">${allRounds.map((r, i) => `<li><strong>Round ${i + 1}: ${esc(r.name)}</strong> — ${describe(r)}</li>`).join("")}</ol>`
        : ""
    }

    <div class="meta">
      ${multi ? "" : `<div><strong>Round:</strong> ${esc(params.roundName)}</div>`}
      <div><strong>${written ? "Available from" : "Scheduled for"}:</strong> ${when}</div>
      ${multi ? "" : `<div><strong>${written ? "Time to answer" : "Duration"}:</strong> about ${params.durationMinutes} minutes</div>`}
      <div><strong>Link valid until:</strong> ${until}</div>
    </div>

    <a href="${params.joinUrl}" class="cta">${multi ? "Start Round 1" : written ? "Open the case study" : "Join the interview"}</a>

    <p style="margin-top:14px;font-size:13px;color:#475569;">You can also sign in to the candidate portal with this email address (<strong>${esc(params.to)}</strong>) to see and complete all your rounds in one place: <a href="${portal}">${portal}</a></p>

    <p style="margin-top:22px;"><strong>Before you start</strong></p>
    <ul class="checklist">${checklist}
    </ul>

    <p class="note">This link is personal to you. Do not forward it. If the timing does not work, reply to this email and the hiring team will reschedule.</p>
  `;

  try {
    await createTransporter().sendMail({
      from: FROM,
      to: params.to,
      subject,
      html: shell(`${multi ? "Interview rounds" : written ? "Case study" : "Interview invitation"} — ${esc(params.jobTitle)}`, body),
      text: `Hi ${params.candidateName},

You have been invited to ${multi ? `${allRounds.length} assessment rounds` : written ? "a written case-study round" : "an AI-led interview"} for the ${params.jobTitle} role at ${params.orgName}.
${multi ? `\n${allRounds.map((r, i) => `Round ${i + 1}: ${r.name} — ${describe(r)}`).join("\n")}\nAll rounds use the link below; the next round opens automatically when you finish one.\n` : ""}
Round: ${params.roundName}
${written ? "Available from" : "Scheduled for"}: ${when}
${written ? "Time to answer" : "Duration"}: about ${params.durationMinutes} minutes
Link valid until: ${until}

Open here: ${params.joinUrl}

Or sign in to the candidate portal with ${params.to} to see all your rounds: ${portal}

${written ? "Use of AI tools to write your answers is not allowed; submissions are analysed for AI-generated content." : "Before you join: use a laptop with Chrome/Edge/Safari, allow camera and microphone access, and sit alone in a quiet, well-lit room. The session is recorded and monitored."}

This link is personal to you — please do not forward it.`,
    });

    return { ok: true, subject };
  } catch (err) {
    return {
      ok: false,
      subject,
      error: err instanceof Error ? err.message : "Unknown mail error",
    };
  }
}

export interface TeamInviteParams {
  to: string;
  orgName: string;
  inviterName: string;
  roleLabel: string;
  inviteUrl: string;
  expiresAt: Date;
}

export async function sendTeamInvite(params: TeamInviteParams): Promise<SendResult> {
  const subject = `${params.inviterName} invited you to ${params.orgName} on RLAI TechEval`;

  const body = `
    <p>Hi,</p>
    <p><strong>${params.inviterName}</strong> has invited you to join <strong>${params.orgName}</strong> on RLAI TechEval as a <strong>${params.roleLabel}</strong>.</p>
    <a href="${params.inviteUrl}" class="cta">Accept invitation</a>
    <p class="note">This invitation expires on ${format(params.expiresAt, "d MMM yyyy, h:mm a")}.</p>
  `;

  try {
    await createTransporter().sendMail({
      from: FROM,
      to: params.to,
      subject,
      html: shell(`Join ${params.orgName}`, body),
      text: `${params.inviterName} has invited you to join ${params.orgName} on RLAI TechEval as a ${params.roleLabel}.

Accept here: ${params.inviteUrl}

This invitation expires on ${format(params.expiresAt, "d MMM yyyy, h:mm a")}.`,
    });

    return { ok: true, subject };
  } catch (err) {
    return {
      ok: false,
      subject,
      error: err instanceof Error ? err.message : "Unknown mail error",
    };
  }
}
