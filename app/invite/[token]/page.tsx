import Link from "next/link";
import Image from "next/image";
import { getServerSession } from "next-auth";
import { AlertCircle, Building2 } from "lucide-react";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ORG_ROLE_CONFIG } from "@/types/interview";
import AcceptInviteButton from "./AcceptInviteButton";

export default async function InvitePage({ params }: { params: { token: string } }) {
  const invite = await prisma.orgInvite.findUnique({
    where: { token: params.token },
    include: {
      org: { select: { id: true, name: true } },
      invitedBy: { select: { name: true } },
    },
  });

  const session = await getServerSession(authOptions);

  let problem: string | null = null;
  if (!invite) {
    problem = "This invitation link is not valid.";
  } else if (invite.revokedAt) {
    problem = "This invitation has been revoked.";
  } else if (invite.acceptedAt) {
    problem = "This invitation has already been used.";
  } else if (invite.expiresAt < new Date()) {
    problem = "This invitation has expired. Ask your admin to send a new one.";
  } else if (
    session?.user?.email &&
    session.user.email.toLowerCase() !== invite.email.toLowerCase()
  ) {
    // The invite is bound to one address — signing in as someone else must not
    // silently grant that person access.
    problem = `This invitation was sent to ${invite.email}, but you are signed in as ${session.user.email}. Sign out and sign in with the invited address.`;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <Image
            src="/rlai-logo.png"
            alt="RLAI"
            width={72}
            height={37}
            className="object-contain"
            unoptimized
          />
          <div>
            <div className="text-base font-bold text-slate-900 leading-none">AI Interviewer</div>
            <div className="text-xs text-slate-400 mt-0.5">by RLAI TechEval</div>
          </div>
        </div>

        <div className="card p-7 text-center">
          {problem ? (
            <>
              <AlertCircle size={30} className="mx-auto text-amber-500 mb-3" />
              <h1 className="text-lg font-bold text-slate-900">Invitation unavailable</h1>
              <p className="text-sm text-slate-500 mt-2">{problem}</p>
              <Link href="/login" className="btn-secondary mt-6 inline-flex">
                Go to sign in
              </Link>
            </>
          ) : invite ? (
            <>
              <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center mx-auto mb-4">
                <Building2 size={22} className="text-indigo-600" />
              </div>

              <h1 className="text-lg font-bold text-slate-900">Join {invite.org.name}</h1>
              <p className="text-sm text-slate-500 mt-2">
                <strong className="text-slate-700">{invite.invitedBy.name}</strong> invited you to
                join as a{" "}
                <strong className="text-slate-700">{ORG_ROLE_CONFIG[invite.role].label}</strong>.
              </p>
              <p className="text-xs text-slate-400 mt-1.5">{ORG_ROLE_CONFIG[invite.role].description}</p>

              {session?.user?.id ? (
                <AcceptInviteButton token={params.token} orgName={invite.org.name} />
              ) : (
                <div className="mt-6 space-y-3">
                  <p className="text-sm text-slate-500">
                    Sign in as <strong className="text-slate-700">{invite.email}</strong> to accept.
                  </p>
                  <Link
                    href={`/login?callbackUrl=${encodeURIComponent(`/invite/${params.token}`)}`}
                    className="btn-primary w-full"
                  >
                    Sign in to accept
                  </Link>
                  <Link
                    href={`/register?email=${encodeURIComponent(invite.email)}&callbackUrl=${encodeURIComponent(`/invite/${params.token}`)}`}
                    className="btn-secondary w-full"
                  >
                    Create an account
                  </Link>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
