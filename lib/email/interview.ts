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
  scheduledAt: Date;
  expiresAt: Date;
  joinUrl: string;
}

export interface SendResult {
  ok: boolean;
  subject: string;
  error?: string;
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
  const subject = `${params.orgName}: Your ${params.roundName} for ${params.jobTitle}`;

  const body = `
    <p>Hi ${params.candidateName},</p>
    <p>You have been invited to an AI-led interview for the <strong>${params.jobTitle}</strong> role at ${params.orgName}.</p>

    <div class="meta">
      <div><strong>Round:</strong> ${params.roundName}</div>
      <div><strong>Scheduled for:</strong> ${format(params.scheduledAt, "EEEE, d MMMM yyyy 'at' h:mm a")}</div>
      <div><strong>Duration:</strong> about ${params.durationMinutes} minutes</div>
      <div><strong>Link valid until:</strong> ${format(params.expiresAt, "d MMM yyyy, h:mm a")}</div>
    </div>

    <a href="${params.joinUrl}" class="cta">Join the interview</a>

    <p style="margin-top:22px;"><strong>Before you join</strong></p>
    <ul class="checklist">
      <li>Use a laptop or desktop with Chrome, Edge or Safari.</li>
      <li>Allow camera and microphone access when prompted — both are required.</li>
      <li>Sit in a quiet, well-lit room where you are alone and clearly visible.</li>
      <li>The session is recorded and monitored. Another person on camera, another voice, or switching tabs will be flagged in your report.</li>
      <li>Speak your answers naturally — the interviewer will ask follow-up questions.</li>
    </ul>

    <p class="note">This link is personal to you. Do not forward it. If the timing does not work, reply to this email and the hiring team will reschedule.</p>
  `;

  try {
    await createTransporter().sendMail({
      from: FROM,
      to: params.to,
      subject,
      html: shell(`Interview invitation — ${params.jobTitle}`, body),
      text: `Hi ${params.candidateName},

You have been invited to an AI-led interview for the ${params.jobTitle} role at ${params.orgName}.

Round: ${params.roundName}
Scheduled for: ${format(params.scheduledAt, "EEEE, d MMMM yyyy 'at' h:mm a")}
Duration: about ${params.durationMinutes} minutes
Link valid until: ${format(params.expiresAt, "d MMM yyyy, h:mm a")}

Join here: ${params.joinUrl}

Before you join: use a laptop with Chrome/Edge/Safari, allow camera and microphone access, and sit alone in a quiet, well-lit room. The session is recorded and monitored.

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
