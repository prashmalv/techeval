import { anthropicProvider } from "./providers/anthropic";
import { azureOpenAiProvider } from "./providers/azure-openai";
import type { AiProvider, ModelTier } from "./providers/types";

export { AiOutputError } from "./providers/types";
export type { ModelTier } from "./providers/types";

/**
 * Which backend serves every AI feature. Set AI_PROVIDER=anthropic to switch
 * back to Claude without touching code — both implementations stay live so a
 * quality or quota problem on one is a one-variable rollback, not a redeploy.
 */
function provider(): AiProvider {
  return process.env.AI_PROVIDER === "anthropic" ? anthropicProvider : azureOpenAiProvider;
}

/** Model behind a tier, recorded on evaluation reports so results stay traceable. */
export function modelFor(tier: ModelTier): string {
  return provider().modelFor(tier);
}


/**
 * Calls the configured model with a JSON Schema and returns the parsed object.
 *
 * Both backends constrain generation to the schema, so the result is valid JSON
 * without a parse-and-retry loop. Pick `tier` by what the call is for: "fast"
 * when someone is waiting on it or it runs constantly, "smart" when a client
 * will read the output.
 */
export async function generateJson<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  tier?: ModelTier;
  /** Covers reasoning + output where a provider shares one budget. */
  maxTokens?: number;
  /** Base64 PDF. Extracted to text automatically on providers without PDF support. */
  pdfBase64?: string;
  /** Base64 JPEG for vision calls. */
  imageBase64?: string;
  /** Extra JPEGs sent before `imageBase64`, e.g. a reference photo. */
  extraImagesBase64?: string[];
}): Promise<T> {
  return provider().generateJson<T>({
    system: opts.system,
    prompt: opts.prompt,
    schema: opts.schema,
    tier: opts.tier ?? "smart",
    maxTokens: opts.maxTokens ?? 16000,
    pdfBase64: opts.pdfBase64,
    imageBase64: opts.imageBase64,
    extraImagesBase64: opts.extraImagesBase64,
  });
}
