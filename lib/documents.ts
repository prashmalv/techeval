import { inflateRawSync } from "zlib";
import type { DocumentMeta } from "@/types/interview";

/**
 * Text and authorship metadata from an uploaded document (JD or written answer).
 *
 * DOCX is read with a tiny built-in ZIP reader rather than a library: we only
 * need two or three XML parts, and Node's zlib already does the decompression.
 */

export const DOC_MIME = {
  PDF: "application/pdf",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  TXT: "text/plain",
  MD: "text/markdown",
} as const;

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 60_000;

export class DocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentError";
  }
}

export type DocKind = "pdf" | "docx" | "txt";

/** Decides the kind from MIME type first, then extension — browsers often send "" for .md/.docx. */
export function detectDocKind(fileName: string, mime: string): DocKind | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (mime === DOC_MIME.PDF || ext === "pdf") return "pdf";
  if (mime === DOC_MIME.DOCX || ext === "docx") return "docx";
  if (mime === DOC_MIME.TXT || mime === DOC_MIME.MD || ext === "txt" || ext === "md") return "txt";
  return null;
}

export interface ExtractedDocument {
  text: string;
  meta: DocumentMeta;
}

export async function extractDocument(
  buffer: Buffer,
  fileName: string,
  mime: string
): Promise<ExtractedDocument> {
  const kind = detectDocKind(fileName, mime);
  if (!kind) {
    throw new DocumentError("Upload a PDF, Word (.docx) or plain-text file. Old .doc files are not supported — save as .docx first.");
  }
  if (buffer.length > MAX_DOC_BYTES) {
    throw new DocumentError("The file is larger than 5 MB.");
  }

  let text = "";
  let meta: Omit<DocumentMeta, "wordCount"> = {};

  if (kind === "pdf") {
    const { extractText, getDocumentProxy, getMeta } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdf, { mergePages: true });
    text = Array.isArray(result.text) ? result.text.join("\n") : result.text;
    try {
      const { info } = await getMeta(pdf);
      const i = (info ?? {}) as Record<string, unknown>;
      meta = {
        application: [i.Creator, i.Producer].filter((v) => typeof v === "string" && v).join(" / ") || undefined,
        createdAt: pdfDate(i.CreationDate),
        modifiedAt: pdfDate(i.ModDate),
      };
    } catch {
      // Metadata is a bonus signal; a PDF without it is still a valid answer.
    }
  } else if (kind === "docx") {
    const entries = readZip(buffer);
    const documentXml = entries.get("word/document.xml");
    if (!documentXml) throw new DocumentError("This does not look like a valid Word document.");
    text = docxXmlToText(documentXml.toString("utf8"));
    meta = docxMeta(entries.get("docProps/app.xml"), entries.get("docProps/core.xml"));
  } else {
    text = buffer.toString("utf8");
  }

  const clean = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length < 20) {
    throw new DocumentError(
      "No readable text was found in this file. If it is a scanned image, upload a text-based PDF or Word file instead."
    );
  }

  const truncated = clean.slice(0, MAX_TEXT_CHARS);
  return {
    text: truncated,
    meta: { ...meta, wordCount: truncated.split(/\s+/).filter(Boolean).length },
  };
}

// ─── DOCX ──────────────────────────────────────────────────────────────────

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** Paragraphs become lines, tabs and breaks are kept, everything else is dropped. */
function docxXmlToText(xml: string): string {
  const token = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>/g;
  return xml
    .split(/<\/w:p>/)
    .map((para) => {
      let line = "";
      for (const m of Array.from(para.matchAll(token))) {
        if (m[1] !== undefined) line += decodeXml(m[1]);
        else if (m[0].startsWith("<w:tab")) line += "\t";
        else line += "\n";
      }
      return line;
    })
    .join("\n");
}

function tag(xml: string | undefined, name: string): string | undefined {
  if (!xml) return undefined;
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decodeXml(m[1]).trim() || undefined : undefined;
}

function docxMeta(app?: Buffer, core?: Buffer): Omit<DocumentMeta, "wordCount"> {
  const appXml = app?.toString("utf8");
  const coreXml = core?.toString("utf8");
  const totalTime = tag(appXml, "TotalTime");
  const revision = tag(coreXml, "cp:revision");
  return {
    application: tag(appXml, "Application"),
    totalEditingMinutes: totalTime !== undefined ? Number(totalTime) : undefined,
    revision: revision !== undefined ? Number(revision) : undefined,
    createdAt: tag(coreXml, "dcterms:created"),
    modifiedAt: tag(coreXml, "dcterms:modified"),
  };
}

/** PDF dates look like D:20241105143000+05'30'. */
function pdfDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = value.match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return undefined;
  const [, y, mo, d, h = "00", mi = "00", s = "00"] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

// ─── Minimal ZIP reader ──────────────────────────────────────────────────────

/** Reads every stored or deflated entry of a ZIP archive via its central directory. */
function readZip(buf: Buffer): Map<string, Buffer> {
  const EOCD_SIG = 0x06054b50;
  const CEN_SIG = 0x02014b50;
  const LOC_SIG = 0x04034b50;

  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new DocumentError("This does not look like a valid Word document.");

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();

  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN_SIG) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    // Only the parts we read; skips images and other large media.
    if (!/^(word\/document\.xml|docProps\/(app|core)\.xml)$/.test(name)) continue;
    if (buf.readUInt32LE(localOffset) !== LOC_SIG) continue;

    const dataStart =
      localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const raw = buf.subarray(dataStart, dataStart + compSize);

    if (method === 0) out.set(name, Buffer.from(raw));
    else if (method === 8) out.set(name, inflateRawSync(raw));
  }

  return out;
}
