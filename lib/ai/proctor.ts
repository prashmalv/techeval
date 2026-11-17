import { generateJson } from "@/lib/ai/client";


export interface FrameAnalysis {
  /** People visible in frame. 0 = candidate stepped away, 2+ = someone else present. */
  faceCount: number;
  /** False when the face is turned away, cropped, backlit, or too dark to identify. */
  faceClearlyVisible: boolean;
  /** A phone, tablet, or second screen being read from. */
  suspiciousDevice: boolean;
  /** Printed notes or a script in shot. */
  readingMaterial: boolean;
  /** One short sentence describing what the frame shows. */
  observation: string;
  /** Compared with the reference photo from the start of the session. */
  identityMatch: "SAME" | "DIFFERENT" | "UNSURE" | "NO_REFERENCE";
}

const FRAME_SCHEMA = {
  type: "object",
  properties: {
    faceCount: {
      type: "integer",
      description: "Number of distinct human faces visible in the image. 0 if nobody is in frame.",
    },
    faceClearlyVisible: {
      type: "boolean",
      description:
        "True only if exactly one face is centred enough and lit enough to be identifiable.",
    },
    suspiciousDevice: {
      type: "boolean",
      description:
        "True if a phone, tablet, or additional screen appears to be in use or being read from.",
    },
    readingMaterial: {
      type: "boolean",
      description: "True if printed notes, books, or papers are visibly being consulted.",
    },
    identityMatch: {
      type: "string",
      enum: ["SAME", "DIFFERENT", "UNSURE", "NO_REFERENCE"],
      description:
        "Only when a reference photo is provided: whether the main person in the current frame is the same individual as in the reference. DIFFERENT only for clearly different facial features (face shape, features, age, gender) — not for lighting, angle, glasses or hair changes. UNSURE if the face is not clear. NO_REFERENCE when no reference photo was given.",
    },
    observation: {
      type: "string",
      description:
        "One factual sentence describing the frame. Describe only what is visible; do not speculate about intent.",
    },
  },
  required: [
    "identityMatch",
    "faceCount",
    "faceClearlyVisible",
    "suspiciousDevice",
    "readingMaterial",
    "observation",
  ],
  additionalProperties: false,
};

/**
 * Classifies one webcam frame.
 *
 * Deliberately narrow: it reports what is visible and never guesses at intent.
 * The judgement about whether the session was honest happens once, at
 * evaluation time, with the transcript alongside it.
 */
export async function analyseFrame(opts: {
  imageBase64: string;
  /** Reference photo of the candidate from the start of the session. */
  referenceBase64?: string | null;
}): Promise<FrameAnalysis> {
  const hasReference = !!opts.referenceBase64;
  return generateJson<FrameAnalysis>({
    system:
      "You monitor remote interview sessions. You report only what is objectively visible in the frame — how many people, whether the face is clear, whether devices or notes are in shot. You never speculate about intent or accuse anyone of anything; a human reviews your observations alongside the transcript.",
    prompt: hasReference
      ? "Two images follow. The FIRST is the reference photo of the candidate, taken when they started the interview. The SECOND is the current webcam frame. Report what is visible in the SECOND image, and whether its main person is the same individual as in the reference."
      : "This is a webcam frame from a candidate taking a remote interview. Report what is visible. No reference photo is provided, so identityMatch is NO_REFERENCE.",
    schema: FRAME_SCHEMA,
    imageBase64: opts.imageBase64,
    extraImagesBase64: hasReference ? [opts.referenceBase64!] : undefined,
    // Runs every ~25s for the whole interview, so it uses the fast tier.
    tier: "fast",
    maxTokens: 2000,
  });
}
