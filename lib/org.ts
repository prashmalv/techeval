import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { OrgRole, roleAtLeast } from "@/types/interview";

export const ORG_COOKIE = "rlai_org";

export interface OrgContext {
  userId: string;
  userName: string;
  userEmail: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  creditBalance: number;
  /** Platform owner's org: never blocked or charged for interviews. */
  unlimitedCredits: boolean;
  role: OrgRole;
}

export interface OrgOption {
  id: string;
  name: string;
  slug: string;
  createdByName: string;
  role: OrgRole;
}

/**
 * Resolves the caller's active organisation.
 *
 * The active org lives in a cookie, but the cookie is never trusted on its own —
 * it only selects among orgs the user actually belongs to. An unknown or stale
 * value silently falls back to the user's first membership.
 *
 * Returns null when the user is signed out or belongs to no organisation.
 */
export async function getOrgContext(): Promise<OrgContext | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;

  const memberships = await prisma.membership.findMany({
    where: { userId: session.user.id, status: "ACTIVE" },
    include: { org: true },
    orderBy: { createdAt: "asc" },
  });

  if (memberships.length === 0) return null;

  const requestedOrgId = cookies().get(ORG_COOKIE)?.value;
  const active =
    memberships.find((m) => m.orgId === requestedOrgId) ?? memberships[0];

  return {
    userId: session.user.id,
    userName: session.user.name ?? "",
    userEmail: session.user.email ?? "",
    orgId: active.orgId,
    orgName: active.org.name,
    orgSlug: active.org.slug,
    creditBalance: active.org.creditBalance,
    unlimitedCredits: active.org.unlimitedCredits,
    role: active.role,
  };
}

/** Every org the caller can switch into, for the org switcher. */
export async function listOrgOptions(userId: string): Promise<OrgOption[]> {
  const memberships = await prisma.membership.findMany({
    where: { userId, status: "ACTIVE" },
    include: { org: { include: { createdBy: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  });

  return memberships.map((m) => ({
    id: m.orgId,
    name: m.org.name,
    slug: m.org.slug,
    createdByName: m.org.createdBy.name,
    role: m.role,
  }));
}

export class OrgAccessError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "OrgAccessError";
  }
}

/**
 * Org context for API routes, with an optional minimum role.
 * Throws OrgAccessError, which `orgErrorResponse` turns into a JSON response.
 */
export async function requireOrg(minimumRole: OrgRole = "VIEWER"): Promise<OrgContext> {
  const ctx = await getOrgContext();
  if (!ctx) {
    throw new OrgAccessError("You are not signed in to an organisation.", 401);
  }
  if (!roleAtLeast(ctx.role, minimumRole)) {
    throw new OrgAccessError(
      `This action needs ${minimumRole} access or higher.`,
      403
    );
  }
  return ctx;
}

/** Builds a unique slug from an org name, e.g. "HROne Prod" -> "hrone-prod-2". */
export async function generateOrgSlug(name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "org";

  let slug = base;
  let suffix = 1;
  while (await prisma.organization.findUnique({ where: { slug } })) {
    suffix += 1;
    slug = `${base}-${suffix}`;
  }
  return slug;
}
