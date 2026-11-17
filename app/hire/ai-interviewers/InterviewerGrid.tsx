"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Search, Trash2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { PRESET_AVATARS, isPresetAvatar, resolveAvatar } from "@/lib/avatars";
import Modal from "../_components/Modal";
import {
  INTERVIEWER_STYLE_CONFIG,
  TTS_VOICES,
  type InterviewerStyle,
} from "@/types/interview";

export interface InterviewerCard {
  id: string;
  name: string;
  headline: string;
  style: InterviewerStyle;
  avatarUrl: string | null;
  voice: string;
  locale: string;
  persona: string;
  greeting: string | null;
  isActive: boolean;
  createdByName: string;
  roundCount: number;
  interviewCount: number;
}

const STYLES = Object.keys(INTERVIEWER_STYLE_CONFIG) as InterviewerStyle[];

const STYLE_TINT: Record<InterviewerStyle, string> = {
  SCREENING: "bg-blue-100 text-blue-700",
  TECHNICAL: "bg-violet-100 text-violet-700",
  MANAGERIAL: "bg-amber-100 text-amber-700",
  HR: "bg-emerald-100 text-emerald-700",
};

interface Props {
  interviewers: InterviewerCard[];
  /** Renders just the create button, for the empty state. */
  emptyStateOnly?: boolean;
}

export default function InterviewerGrid({ interviewers, emptyStateOnly }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [styleFilter, setStyleFilter] = useState<string>("");
  const [editing, setEditing] = useState<InterviewerCard | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = interviewers.filter((i) => {
    const matchesQuery =
      !query.trim() ||
      i.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      i.headline.toLowerCase().includes(query.trim().toLowerCase());
    const matchesStyle = !styleFilter || i.style === styleFilter;
    return matchesQuery && matchesStyle;
  });

  async function remove(card: InterviewerCard) {
    const inUse = card.roundCount > 0 || card.interviewCount > 0;

    if (
      !confirm(
        inUse
          ? `${card.name} is used by ${card.roundCount} round(s) and ${card.interviewCount} interview(s), so it will be deactivated rather than deleted. Continue?`
          : `Delete ${card.name}? This cannot be undone.`
      )
    ) {
      return;
    }

    setBusyId(card.id);
    try {
      const res = await fetch(`/api/hire/ai-interviewers/${card.id}`, { method: "DELETE" });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error ?? "Could not remove the interviewer");
        return;
      }

      toast.success(body.message ?? `${card.name} deleted`);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  if (emptyStateOnly) {
    return (
      <>
        <button onClick={() => setCreating(true)} className="btn-primary">
          <Plus size={16} /> Create AI interviewer
        </button>
        <InterviewerFormModal
          open={creating}
          onClose={() => setCreating(false)}
          existing={null}
        />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex gap-3 flex-1 min-w-64">
          <div className="relative flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              className="input pl-8 text-sm py-2"
            />
          </div>
          <select
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            className="input text-sm py-2 pr-8 w-auto"
          >
            <option value="">All styles</option>
            {STYLES.map((s) => (
              <option key={s} value={s}>
                {INTERVIEWER_STYLE_CONFIG[s].label}
              </option>
            ))}
          </select>
        </div>

        <button onClick={() => setCreating(true)} className="btn-primary text-sm py-2 shrink-0">
          <Plus size={15} /> Create AI Interviewer
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card py-14 text-center text-slate-400 text-sm">
          No interviewers match your filters.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((card) => (
            <div
              key={card.id}
              className={`card overflow-hidden flex flex-col ${!card.isActive ? "opacity-60" : ""}`}
            >
              <div className="relative aspect-[4/3] bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                {/* Own URL, or a preset portrait matching the voice. A plain img
                    keeps recruiter-supplied hosts working without next.config changes. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveAvatar(card.avatarUrl, card.voice, card.name)}
                  alt={card.name}
                  className={
                    card.avatarUrl && !isPresetAvatar(card.avatarUrl)
                      ? "w-full h-full object-cover"
                      : "h-[80%] aspect-square object-contain"
                  }
                />

                <span
                  className={`absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE_TINT[card.style]}`}
                >
                  {INTERVIEWER_STYLE_CONFIG[card.style].label}
                </span>

                {!card.isActive && (
                  <span className="absolute top-2.5 right-2.5 badge-gray text-xs">Inactive</span>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col">
                <div className="font-bold text-slate-900">{card.name}</div>
                <div className="text-sm text-slate-500 truncate" title={card.headline}>
                  {card.headline}
                </div>

                <div className="flex items-center gap-1.5 mt-2.5 text-xs text-slate-400">
                  <Volume2 size={12} />
                  <span className="truncate">
                    {TTS_VOICES.find((v) => v.id === card.voice)?.label ?? card.voice}
                  </span>
                </div>

                <div className="text-xs text-slate-400 mt-1">
                  {card.roundCount} round{card.roundCount === 1 ? "" : "s"} ·{" "}
                  {card.interviewCount} interview{card.interviewCount === 1 ? "" : "s"}
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    onClick={() => setEditing(card)}
                    className="btn-secondary flex-1 text-xs py-1.5"
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    onClick={() => remove(card)}
                    disabled={busyId === card.id}
                    className="rounded-lg border border-slate-300 p-2 text-slate-400 hover:border-red-300 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                    aria-label={`Remove ${card.name}`}
                  >
                    {busyId === card.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <InterviewerFormModal open={creating} onClose={() => setCreating(false)} existing={null} />
      {editing && (
        <InterviewerFormModal open onClose={() => setEditing(null)} existing={editing} />
      )}
    </>
  );
}

function InterviewerFormModal({
  open,
  onClose,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  existing: InterviewerCard | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(existing?.name ?? "");
  const [headline, setHeadline] = useState(existing?.headline ?? "");
  const [style, setStyle] = useState<InterviewerStyle>(existing?.style ?? "TECHNICAL");
  const [voice, setVoice] = useState(existing?.voice ?? TTS_VOICES[0].id);
  const [avatarUrl, setAvatarUrl] = useState(existing?.avatarUrl ?? "");
  const [persona, setPersona] = useState(existing?.persona ?? "");
  const [greeting, setGreeting] = useState(existing?.greeting ?? "");
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch(
        existing ? `/api/hire/ai-interviewers/${existing.id}` : "/api/hire/ai-interviewers",
        {
          method: existing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            headline,
            style,
            voice,
            avatarUrl: avatarUrl || (existing ? null : ""),
            persona,
            greeting: greeting || (existing ? null : ""),
            isActive,
          }),
        }
      );

      const body = await res.json();
      if (!res.ok) {
        toast.error(body.error ?? "Could not save the interviewer");
        return;
      }

      toast.success(existing ? `${name} updated` : `${name} created`);
      onClose();
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={existing ? `Edit ${existing.name}` : "Create AI interviewer"}
      subtitle="The persona and voice the candidate hears during the interview."
      size="max-w-2xl"
    >
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rohit"
              required
              minLength={2}
              maxLength={60}
            />
          </div>
          <div>
            <label className="label">
              Headline <span className="text-red-500">*</span>
            </label>
            <input
              className="input"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Data Engineering Expert"
              required
              minLength={2}
              maxLength={120}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">
              Interview style <span className="text-red-500">*</span>
            </label>
            <select
              className="input"
              value={style}
              onChange={(e) => setStyle(e.target.value as InterviewerStyle)}
            >
              {STYLES.map((s) => (
                <option key={s} value={s}>
                  {INTERVIEWER_STYLE_CONFIG[s].label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400 mt-1">
              {INTERVIEWER_STYLE_CONFIG[style].guidance}
            </p>
          </div>
          <div>
            <label className="label">
              Voice <span className="text-red-500">*</span>
            </label>
            <select className="input" value={voice} onChange={(e) => setVoice(e.target.value)}>
              {TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Portrait</label>
          <div className="flex flex-wrap gap-3 mb-2">
            <button
              type="button"
              onClick={() => setAvatarUrl("")}
              className={`rounded-full w-16 h-16 border-2 text-[10px] font-semibold text-slate-500 ${
                avatarUrl === "" ? "border-indigo-500" : "border-slate-200"
              }`}
            >
              Auto by voice
            </button>
            {PRESET_AVATARS.map((a) => (
              <button
                key={a.url}
                type="button"
                title={a.label}
                onClick={() => setAvatarUrl(a.url)}
                className={`rounded-full border-2 ${avatarUrl === a.url ? "border-indigo-500" : "border-transparent"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.label} className="w-16 h-16 rounded-full" />
              </button>
            ))}
          </div>
          <input
            type="url"
            className="input"
            value={isPresetAvatar(avatarUrl) ? "" : avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="Or paste your own image URL (https://…)"
          />
          <p className="text-xs text-slate-400 mt-1">
            Shown to the candidate in the interview room. &quot;Auto&quot; picks a male or female
            portrait to match the selected voice.
          </p>
        </div>

        <div>
          <label className="label">Opening greeting</label>
          <textarea
            className="input text-sm"
            rows={2}
            value={greeting}
            onChange={(e) => setGreeting(e.target.value)}
            placeholder="Hi {{candidate}}, I'm {{interviewer}}. This is your {{round}} for the {{job}} role, and it should take about {{duration}} minutes."
            maxLength={1000}
          />
          <p className="text-xs text-slate-400 mt-1">
            Supports {"{{candidate}}"}, {"{{interviewer}}"}, {"{{round}}"}, {"{{job}}"} and{" "}
            {"{{duration}}"}. Leave blank for an auto-generated greeting.
          </p>
        </div>

        <div>
          <label className="label">
            Persona instructions
            {!existing && (
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                — leave blank to use a sensible default for this style
              </span>
            )}
          </label>
          <textarea
            className="input text-sm font-mono leading-relaxed"
            rows={7}
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            placeholder="How should this interviewer behave? Tone, pacing, how hard to push on vague answers…"
            maxLength={4000}
          />
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span className="text-sm text-slate-700">
            Active — available to assign to rounds and interviews
          </span>
        </label>

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Saving…
              </>
            ) : existing ? (
              "Save changes"
            ) : (
              "Create interviewer"
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
