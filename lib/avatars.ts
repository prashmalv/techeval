import { TTS_VOICES } from "@/types/interview";

/** Built-in interviewer portraits, served from /public/avatars. */
export const PRESET_AVATARS = [
  { url: "/avatars/female-1.svg", gender: "female", label: "Female · long hair" },
  { url: "/avatars/female-2.svg", gender: "female", label: "Female · glasses" },
  { url: "/avatars/male-1.svg", gender: "male", label: "Male · suit" },
  { url: "/avatars/male-2.svg", gender: "male", label: "Male · beard & glasses" },
] as const;

export function isPresetAvatar(url: string): boolean {
  return PRESET_AVATARS.some((a) => a.url === url);
}

function voiceGender(voice: string): "male" | "female" {
  const label = TTS_VOICES.find((v) => v.id === voice)?.label.toLowerCase() ?? "";
  return label.includes("(male)") ? "male" : "female";
}

/**
 * The picture to show for an interviewer: their own avatar if set, otherwise a
 * preset matching their voice's gender, picked stably from their name so two
 * interviewers of the same gender usually look different.
 */
export function resolveAvatar(avatarUrl: string | null | undefined, voice: string, name: string): string {
  if (avatarUrl) return avatarUrl;
  const gender = voiceGender(voice);
  const options = PRESET_AVATARS.filter((a) => a.gender === gender);
  const hash = Array.from(name).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return options[hash % options.length].url;
}
