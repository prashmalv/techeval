"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Copy, Loader2, Mail, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import Modal from "../_components/Modal";
import {
  MemberStatus,
  ORG_ROLE_CONFIG,
  OrgRole,
  roleAtLeast,
} from "@/types/interview";

interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: OrgRole;
  status: MemberStatus;
}

interface Invite {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
}

interface Props {
  members: Member[];
  invites: Invite[];
  currentUserId: string;
  currentRole: OrgRole;
}

const ROLES = Object.keys(ORG_ROLE_CONFIG) as OrgRole[];

export default function TeamTable({ members, invites, currentUserId, currentRole }: Props) {
  const router = useRouter();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const canManage = roleAtLeast(currentRole, "ADMIN");

  async function changeRole(member: Member, role: OrgRole) {
    setBusyId(member.id);
    try {
      const res = await fetch(`/api/hire/team/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not change the role");
        return;
      }

      toast.success(`${member.name} is now ${ORG_ROLE_CONFIG[role].label}`);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember(member: Member) {
    const self = member.userId === currentUserId;
    if (
      !confirm(
        self
          ? "Remove yourself from this organisation? You will lose access immediately."
          : `Remove ${member.name} from this organisation?`
      )
    ) {
      return;
    }

    setBusyId(member.id);
    try {
      const res = await fetch(`/api/hire/team/${member.id}`, { method: "DELETE" });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error ?? "Could not remove the member");
        return;
      }

      toast.success("Member removed");
      if (self) window.location.href = "/onboarding";
      else router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="flex justify-end mb-4">
        {canManage && (
          <button onClick={() => setInviteOpen(true)} className="btn-primary text-sm py-2">
            <UserPlus size={15} /> Invite team member
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["User", "Email", "Contact number", "Role", "Status", ""].map((h, i) => (
                  <th
                    key={i}
                    className="text-left px-4 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wide"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => {
                const editable =
                  canManage && (roleAtLeast(currentRole, m.role) || m.userId === currentUserId);

                return (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">
                        {m.name}
                        {m.userId === currentUserId && (
                          <span className="text-xs text-slate-400 font-normal ml-1.5">(you)</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{m.email}</td>
                    <td className="px-4 py-3.5 text-slate-600">{m.phone ?? "—"}</td>
                    <td className="px-4 py-3.5">
                      {editable ? (
                        <select
                          value={m.role}
                          onChange={(e) => changeRole(m, e.target.value as OrgRole)}
                          disabled={busyId === m.id}
                          className="input text-xs py-1.5 pr-7 w-auto"
                        >
                          {ROLES.filter((r) => roleAtLeast(currentRole, r)).map((r) => (
                            <option key={r} value={r}>
                              {ORG_ROLE_CONFIG[r].label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-700">{ORG_ROLE_CONFIG[m.role].label}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={
                          m.status === "ACTIVE"
                            ? "badge-green text-xs"
                            : m.status === "PENDING"
                              ? "badge-yellow text-xs"
                              : "badge-gray text-xs"
                        }
                      >
                        {m.status.charAt(0) + m.status.slice(1).toLowerCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {editable && (
                        <button
                          onClick={() => removeMember(m)}
                          disabled={busyId === m.id}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                          aria-label={`Remove ${m.name}`}
                        >
                          {busyId === m.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 text-xs text-slate-500">
          Showing {members.length} member{members.length === 1 ? "" : "s"}
        </div>
      </div>

      {invites.length > 0 && (
        <div className="card mt-5 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <Mail size={14} /> Pending invitations
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {invites.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-sm text-slate-800">{inv.email}</div>
                  <div className="text-xs text-slate-400">
                    {ORG_ROLE_CONFIG[inv.role].label} · expires{" "}
                    {format(new Date(inv.expiresAt), "d MMM yyyy, h:mm a")}
                  </div>
                </div>
                <span className="badge-yellow text-xs">Pending</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        currentRole={currentRole}
      />
    </>
  );
}

function InviteModal({
  open,
  onClose,
  currentRole,
}: {
  open: boolean;
  onClose: () => void;
  currentRole: OrgRole;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("RECRUITER");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ inviteUrl: string; emailSent: boolean; emailError?: string } | null>(
    null
  );

  const grantableRoles = ROLES.filter((r) => roleAtLeast(currentRole, r));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch("/api/hire/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not send the invitation");
        return;
      }

      setResult({
        inviteUrl: body.inviteUrl,
        emailSent: body.emailSent,
        emailError: body.emailError,
      });

      if (body.emailSent) toast.success(`Invitation sent to ${email}`);
      else toast.warning("Invitation created, but the email failed. Share the link manually.");

      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function close() {
    setResult(null);
    setEmail("");
    setRole("RECRUITER");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && close()}
      title="Invite team member"
      subtitle="They will get an email with a link to join this organisation."
    >
      {result ? (
        <div className="space-y-4">
          <div
            className={`rounded-lg px-4 py-3 text-sm ${
              result.emailSent
                ? "bg-emerald-50 border border-emerald-200 text-emerald-900"
                : "bg-amber-50 border border-amber-200 text-amber-900"
            }`}
          >
            {result.emailSent
              ? `Invitation emailed to ${email}.`
              : `The invitation was created, but the email could not be sent${
                  result.emailError ? `: ${result.emailError}` : ""
                }. Share the link below instead.`}
          </div>

          <div>
            <label className="label">Invitation link</label>
            <div className="flex gap-2">
              <input
                readOnly
                value={result.inviteUrl}
                className="input text-xs font-mono bg-slate-50"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(result.inviteUrl);
                  toast.success("Link copied");
                }}
                className="btn-secondary shrink-0"
              >
                <Copy size={15} /> Copy
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button onClick={close} className="btn-primary">
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="label">
              Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              required
            />
          </div>

          <div>
            <label className="label">
              Role <span className="text-red-500">*</span>
            </label>
            <select
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value as OrgRole)}
            >
              {grantableRoles.map((r) => (
                <option key={r} value={r}>
                  {ORG_ROLE_CONFIG[r].label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400 mt-1">{ORG_ROLE_CONFIG[role].description}</p>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={close} disabled={saving} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving || !email} className="btn-primary">
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Sending…
                </>
              ) : (
                "Send invitation"
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
