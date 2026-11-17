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
    observation: {
      type: "string",
      description:
        "One factual sentence describing the frame. Describe only what is visible; do not speculate about intent.",
    },
  },
  required: [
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
}): Promise<FrameAnalysis> {
  return generateJson<FrameAnalysis>({
    system:
      "You monitor remote interview sessions. You report only what is objectively visible in the frame — how many people, whether the face is clear, whether devices or notes are in shot. You never speculate about intent or accuse anyone of anything; a human reviews your observations alongside the transcript.",
    prompt:
      "This is a webcam frame from a candidate taking a remote interview. Report what is visible.",
    schema: FRAME_SCHEMA,
    imageBase64: opts.imageBase64,
    // Runs every ~25s for the whole interview, so it uses the fast tier.
    tier: "fast",
    maxTokens: 2000,
  });
}
