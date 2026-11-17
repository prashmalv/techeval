import { randomBytes } from "crypto";

/**
 * URL-safe random token for interview access links and team invites.
 * 32 bytes of CSPRNG output — these links are the only thing standing between
 * the public internet and a candidate's interview session.
 */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function interviewJoinUrl(accessToken: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
  return `${base.replace(/\/$/, "")}/live/${accessToken}`;
}

export function teamInviteUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
  return `${base.replace(/\/$/, "")}/invite/${token}`;
}

/** Interview links expire this long after the scheduled slot unless overridden. */
export const DEFAULT_INTERVIEW_VALIDITY_HOURS = 72;

export const DEFAULT_TEAM_INVITE_VALIDITY_DAYS = 7;
