import { AzureOpenAI } from "openai";
import { AiOutputError } from "./types";
import type { AiProvider, JsonRequest, ModelTier } from "./types";

/** Upper bound on completion tokens per request; gpt-4o-class deployments cap at 16,384. */
const MAX_COMPLETION_TOKENS = Number(process.env.AZURE_OPENAI_MAX_COMPLETION_TOKENS) || 16384;

const clients = new Map<ModelTier, AzureOpenAI>();

/**
 * One client per tier.
 *
 * Each tier can point at its own Azure resource via the _FAST / _SMART
 * variables, falling back to the shared endpoint. That matters because the two
 * models are not always deployed together, and because putting a busy tier on
 * its own resource keeps it from eating another workload's quota.
 */
function client(tier: ModelTier): AzureOpenAI {
  const existing = clients.get(tier);
  if (existing) return existing;

  const suffix = tier.toUpperCase();
  const endpoint =
    process.env[`AZURE_OPENAI_ENDPOINT_${suffix}`] || process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey =
    process.env[`AZURE_OPENAI_API_KEY_${suffix}`] || process.env.AZURE_OPENAI_API_KEY;

  if (!endpoint || !apiKey) {
    throw new Error(
      `Azure OpenAI is not configured for the "${tier}" tier. Set AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_API_KEY (or the _${suffix} variants).`
    );
  }

  const created = new AzureOpenAI({
    endpoint,
    apiKey,
    // Structured outputs (json_schema) need 2024-08-01-preview or later.
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-10-21",
  });
  clients.set(tier, created);
  return created;
}

/** Deployment names, not model names — Azure routes by deployment. */
function deployment(tier: ModelTier): string {
  const name =
    tier === "fast"
      ? process.env.AZURE_OPENAI_DEPLOYMENT_FAST
      : process.env.AZURE_OPENAI_DEPLOYMENT_SMART;

  if (!name) {
    throw new Error(
      `No Azure OpenAI deployment configured for the "${tier}" tier. Set AZURE_OPENAI_DEPLOYMENT_${tier.toUpperCase()}.`
    );
  }
  return name;
}

/**
 * Makes a JSON Schema satisfy OpenAI's strict structured-output rules:
 * every object must set `additionalProperties: false` and list *all* of its
 * properties as required. Applied defensively so a schema edited later can't
 * silently start failing at request time.
 */
function toStrictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStrictSchema);
  if (!schema || typeof schema !== "object") return schema;

  const node: Record<string, unknown> = { ...(schema as Record<string, unknown>) };

  for (const key of Object.keys(node)) {
    if (key !== "required") node[key] = toStrictSchema(node[key]);
  }

  if (node.type === "object" && node.properties && typeof node.properties === "object") {
    node.additionalProperties = false;
    node.required = Object.keys(node.properties as Record<string, unknown>);
  }
  return node;
}

/**
 * Extracts text from a PDF so it can be sent as prompt text.
 *
 * Azure OpenAI chat completions accept images but not PDF documents, so unlike
 * the Claude backend the file cannot be passed through untouched. A scanned
 * (image-only) resume yields little or no text — that is reported rather than
 * silently sending an empty prompt and getting invented data back.
 */
async function pdfToText(base64: string): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const buffer = Buffer.from(base64, "base64");

  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });

  const clean = (Array.isArray(text) ? text.join("\n") : text).trim();

  if (clean.length < 40) {
    throw new AiOutputError(
      "No readable text could be extracted from this PDF. If it is a scanned image, please upload a text-based PDF instead."
    );
  }
  // Long resumes get truncated rather than blowing the context window.
  return clean.slice(0, 60_000);
}

/**
 * Azure OpenAI backend. Uses two deployments — a fast one for live and
 * high-volume calls, a stronger one for the work a client reads.
 */
export const azureOpenAiProvider: AiProvider = {
  name: "azure-openai",

  modelFor(tier) {
    return `azure/${deployment(tier)}`;
  },

  async generateJson<T>(req: JsonRequest): Promise<T> {
    let prompt = req.prompt;

    if (req.pdfBase64) {
      const text = await pdfToText(req.pdfBase64);
      prompt = `${prompt}\n\n--- BEGIN DOCUMENT TEXT ---\n${text}\n--- END DOCUMENT TEXT ---`;
    }

    const userContent: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    > = [];

    for (const image of [...(req.extraImagesBase64 ?? []), ...(req.imageBase64 ? [req.imageBase64] : [])]) {
      userContent.push({
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${image}` },
      });
    }
    userContent.push({ type: "text", text: prompt });

    const response = await client(req.tier).chat.completions.create({
      model: deployment(req.tier),
      // Callers size budgets for the largest models; never ask a deployment for
      // more than it can return, or Azure rejects the whole request.
      max_tokens: Math.min(req.maxTokens, MAX_COMPLETION_TOKENS),
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: userContent },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "result",
          strict: true,
          schema: toStrictSchema(req.schema) as Record<string, unknown>,
        },
      },
    });

    const choice = response.choices[0];

    if (choice?.finish_reason === "content_filter") {
      throw new AiOutputError(
        "Azure's content filter blocked this request. Please review the input and try again."
      );
    }
    if (choice?.finish_reason === "length") {
      throw new AiOutputError(
        `The AI response was cut short at ${req.maxTokens} tokens. Please try again.`
      );
    }

    const text = choice?.message?.content;
    if (!text) {
      throw new AiOutputError("The AI returned no usable output.");
    }

    return JSON.parse(text) as T;
  },
};
