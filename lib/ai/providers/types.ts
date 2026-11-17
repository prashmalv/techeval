/**
 * Provider-agnostic contract for every AI call the product makes.
 *
 * Two model tiers, chosen per call site rather than per provider:
 *  - "fast"  — high volume or latency-critical (live interviewer turns,
 *              proctoring frames, resume extraction). The candidate or the
 *              recruiter is waiting on these.
 *  - "smart" — quality-critical and infrequent (evaluation reports, job
 *              descriptions the client will read).
 */
export type ModelTier = "fast" | "smart";

export interface JsonRequest {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  tier: ModelTier;
  /** Covers reasoning + output on providers where the two share a budget. */
  maxTokens: number;
  /** Base64 PDF. Providers without native PDF support extract the text first. */
  pdfBase64?: string;
  /** Base64 JPEG for vision calls. */
  imageBase64?: string;
  /** Extra base64 JPEGs sent BEFORE `imageBase64`, e.g. a reference photo to compare against. */
  extraImagesBase64?: string[];
}

export interface AiProvider {
  readonly name: string;
  /** Model actually used for a tier, for logging and stored on reports. */
  modelFor(tier: ModelTier): string;
  generateJson<T>(req: JsonRequest): Promise<T>;
}

/** Thrown when the model produced no usable output; callers surface it to the user. */
export class AiOutputError extends Error {}
