import Anthropic from "@anthropic-ai/sdk";
import { AiOutputError } from "./types";
import type { AiProvider, JsonRequest, ModelTier } from "./types";

let cached: Anthropic | null = null;

function client(): Anthropic {
  if (!cached) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is not configured");
    }
    cached = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return cached;
}

const MODELS: Record<ModelTier, string> = {
  fast: process.env.ANTHROPIC_MODEL_FAST || "claude-opus-5",
  smart: process.env.ANTHROPIC_MODEL_SMART || "claude-opus-5",
};

/**
 * Claude backend.
 *
 * Note on budgets: thinking is on by default and `max_tokens` caps thinking
 * *plus* the visible answer, so callers must leave far more headroom than the
 * JSON alone needs. Requests stream so a long generation can't hit a timeout.
 */
export const anthropicProvider: AiProvider = {
  name: "anthropic",

  modelFor(tier) {
    return MODELS[tier];
  },

  async generateJson<T>(req: JsonRequest): Promise<T> {
    const content: Anthropic.ContentBlockParam[] = [];

    if (req.pdfBase64) {
      content.push({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: req.pdfBase64 },
      });
    }
    for (const image of [...(req.extraImagesBase64 ?? []), ...(req.imageBase64 ? [req.imageBase64] : [])]) {
      content.push({
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: image },
      });
    }
    content.push({ type: "text", text: req.prompt });

    const stream = client().messages.stream({
      model: MODELS[req.tier],
      max_tokens: req.maxTokens,
      system: req.system,
      output_config: {
        effort: req.tier === "fast" ? "low" : "high",
        format: { type: "json_schema", schema: req.schema },
      },
      messages: [{ role: "user", content }],
    });

    const response = await stream.finalMessage();

    if (response.stop_reason === "refusal") {
      throw new AiOutputError(
        "The AI declined this request. Please review the input and try again."
      );
    }
    if (response.stop_reason === "max_tokens") {
      throw new AiOutputError(
        `The AI response was cut short (used ${response.usage.output_tokens} of ${req.maxTokens} tokens). Please try again.`
      );
    }

    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") {
      throw new AiOutputError("The AI returned no usable output.");
    }

    return JSON.parse(block.text) as T;
  },
};
