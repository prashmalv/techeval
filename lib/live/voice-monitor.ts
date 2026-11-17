/**
 * Watches the candidate's microphone for a second human voice.
 *
 * Runs Azure's real-time speaker diarization (ConversationTranscriber) on the
 * same mic stream, independently of the recogniser that drives the interview —
 * if this fails, the interview carries on unaffected.
 *
 * Two things get reported as MULTIPLE_VOICES proctoring events:
 *  1. Any speaker other than the candidate saying a meaningful amount.
 *  2. The candidate repeating, shortly afterwards, what that other voice said —
 *     the classic "someone off-camera is feeding answers" pattern.
 */

import type { SpeechCredentials } from "@/lib/live/speech-client";

type SpeechSdk = typeof import("microsoft-cognitiveservices-speech-sdk");

interface Segment {
  speakerId: string;
  text: string;
  at: number;
}

interface Options {
  token: string;
  /** Milliseconds since the AI interviewer last stopped speaking (0 while it speaks). */
  interviewerQuietForMs: () => number;
}

/** Interviewer audio leaking from speakers can be diarized as a second voice; skip this tail after TTS. */
const TTS_TAIL_MS = 1500;
/** Words another speaker must say before it is reported, to ride out diarization noise. */
const MIN_OTHER_WORDS = 6;
/** Minimum gap between "another voice" reports, so a chatty room does not flood the log. */
const REPORT_COOLDOWN_MS = 45_000;
/** How far back to look for words the candidate might be repeating. */
const REPEAT_WINDOW_MS = 20_000;

const STOP_WORDS = new Set(
  "the a an and or but of to in on for with is are was were be been it this that these those you your we our they their i my me as at by from so if then than can will would should could do does did not no yes have has had what which who how why when where there here use using".split(
    " "
  )
);

function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

export class VoiceMonitor {
  private transcriber: import("microsoft-cognitiveservices-speech-sdk").ConversationTranscriber | null = null;
  private segments: Segment[] = [];
  private wordsBySpeaker = new Map<string, number>();
  private reportedSpeakers = new Set<string>();
  private lastReportAt = 0;
  private stopped = false;

  constructor(private readonly opts: Options) {}

  async start(credentials: SpeechCredentials, stream: MediaStream): Promise<void> {
    const sdk: SpeechSdk = await import("microsoft-cognitiveservices-speech-sdk");
    if (this.stopped) return;

    const config = sdk.SpeechConfig.fromAuthorizationToken(credentials.token, credentials.region);
    config.speechRecognitionLanguage = credentials.locale;

    this.transcriber = new sdk.ConversationTranscriber(config, sdk.AudioConfig.fromStreamInput(stream));
    this.transcriber.transcribed = (_s, e) => {
      if (e.result.reason !== sdk.ResultReason.RecognizedSpeech) return;
      this.onSegment(e.result.speakerId, e.result.text);
    };

    await new Promise<void>((resolve, reject) =>
      this.transcriber!.startTranscribingAsync(() => resolve(), (err) => reject(new Error(err)))
    );
  }

  private onSegment(speakerId: string | undefined, rawText: string) {
    const text = rawText.trim();
    if (!speakerId || speakerId === "Unknown" || !text) return;
    if (this.opts.interviewerQuietForMs() < TTS_TAIL_MS) return;

    const words = text.split(/\s+/).length;
    if (words < 2) return;

    const now = Date.now();
    this.wordsBySpeaker.set(speakerId, (this.wordsBySpeaker.get(speakerId) ?? 0) + words);
    this.segments.push({ speakerId, text, at: now });
    this.segments = this.segments.filter((s) => now - s.at < 5 * 60_000);

    const candidate = this.primarySpeaker();

    if (speakerId === candidate) {
      this.checkRepetition(text, now, candidate);
      return;
    }

    const said = this.wordsBySpeaker.get(speakerId) ?? 0;
    const firstTime = !this.reportedSpeakers.has(speakerId);
    if (said >= MIN_OTHER_WORDS && (firstTime || now - this.lastReportAt > REPORT_COOLDOWN_MS)) {
      this.reportedSpeakers.add(speakerId);
      this.report(`A second voice was heard on the candidate's microphone: "${text.slice(0, 200)}"`);
    }
  }

  /** The candidate is whoever has said the most so far. */
  private primarySpeaker(): string | null {
    let best: string | null = null;
    let max = 0;
    this.wordsBySpeaker.forEach((count, id) => {
      if (count > max) {
        max = count;
        best = id;
      }
    });
    return best;
  }

  private checkRepetition(candidateText: string, now: number, candidate: string) {
    const said = new Set(contentWords(candidateText));
    if (said.size < 3) return;

    const prompt = this.segments
      .filter((s) => s.speakerId !== candidate && now - s.at < REPEAT_WINDOW_MS && s.at < now)
      .map((s) => s.text)
      .join(" ");
    if (!prompt) return;

    const promptWords = Array.from(new Set(contentWords(prompt)));
    const overlap = promptWords.filter((w) => said.has(w));
    if (overlap.length >= 4 && overlap.length / promptWords.length >= 0.5) {
      this.report(
        `Candidate appears to repeat what another voice said moments earlier. Other voice: "${prompt.slice(0, 160)}" — candidate: "${candidateText.slice(0, 160)}"`,
        true
      );
    }
  }

  private report(detail: string, force = false) {
    const now = Date.now();
    if (!force && now - this.lastReportAt < 5_000) return;
    this.lastReportAt = now;
    void fetch(`/api/live/${this.opts.token}/proctor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "MULTIPLE_VOICES", detail: detail.slice(0, 500) }),
      keepalive: true,
    }).catch(() => {
      // Best effort, like all proctoring.
    });
  }

  async stop(): Promise<void> {
    this.stopped = true;
    const t = this.transcriber;
    this.transcriber = null;
    if (!t) return;
    await new Promise<void>((resolve) => t.stopTranscribingAsync(() => resolve(), () => resolve()));
    t.close();
  }
}
