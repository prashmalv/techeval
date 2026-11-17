/**
 * Browser-side Azure Speech controller: streaming speech-to-text for the
 * candidate, neural text-to-speech for the interviewer.
 *
 * The SDK is imported dynamically because it touches browser globals at module
 * scope and would break server rendering of the page that uses it.
 */

type SpeechSdk = typeof import("microsoft-cognitiveservices-speech-sdk");

export interface SpeechCredentials {
  token: string;
  region: string;
  voice: string;
  locale: string;
}

export interface SpeechHandlers {
  /** Live partial transcript, for the "listening" caption. */
  onPartial: (text: string) => void;
  /** A completed utterance. Fires once per pause in speech. */
  onFinal: (text: string) => void;
  /** Candidate has been silent long enough that their turn is over. */
  onTurnEnd: (fullUtterance: string) => void;
  onError: (message: string) => void;
}

/**
 * How long the candidate must stay quiet before we treat their turn as finished.
 * Long enough to think mid-answer, short enough not to feel like a dead line.
 */
const SILENCE_TIMEOUT_MS = 2500;

export class SpeechController {
  private sdk: SpeechSdk | null = null;
  private recognizer: import("microsoft-cognitiveservices-speech-sdk").SpeechRecognizer | null = null;
  private synthesizer: import("microsoft-cognitiveservices-speech-sdk").SpeechSynthesizer | null = null;
  private credentials: SpeechCredentials | null = null;
  private handlers: SpeechHandlers | null = null;

  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingUtterance: string[] = [];

  /** True while the interviewer is talking — recognition is muted so we never transcribe our own voice. */
  private speaking = false;
  /** When the interviewer last finished speaking, for the voice monitor's echo guard. */
  private lastSpokeEndedAt = 0;
  /** True when we want the candidate's speech captured. */
  private listening = false;
  private disposed = false;

  /**
   * @param stream The camera/mic stream the interview room already opened.
   *   Reusing it matters: `fromDefaultMicrophoneInput()` would open a *second*
   *   mic capture, which some browsers refuse outright and which would leave
   *   recognition listening to a different stream than the one being recorded.
   */
  async init(
    credentials: SpeechCredentials,
    handlers: SpeechHandlers,
    stream?: MediaStream
  ): Promise<void> {
    this.credentials = credentials;
    this.handlers = handlers;
    this.sdk = await import("microsoft-cognitiveservices-speech-sdk");

    const speechConfig = this.sdk.SpeechConfig.fromAuthorizationToken(
      credentials.token,
      credentials.region
    );
    speechConfig.speechRecognitionLanguage = credentials.locale;
    speechConfig.speechSynthesisVoiceName = credentials.voice;

    const audioConfig = stream
      ? this.sdk.AudioConfig.fromStreamInput(stream)
      : this.sdk.AudioConfig.fromDefaultMicrophoneInput();
    this.recognizer = new this.sdk.SpeechRecognizer(speechConfig, audioConfig);

    this.recognizer.recognizing = (_s, e) => {
      if (!this.listening || this.speaking) return;
      this.handlers?.onPartial(e.result.text);
      // Any speech resets the countdown to end-of-turn.
      this.armSilenceTimer();
    };

    this.recognizer.recognized = (_s, e) => {
      if (!this.listening || this.speaking) return;
      if (e.result.reason !== this.sdk!.ResultReason.RecognizedSpeech) return;

      const text = e.result.text.trim();
      if (!text) return;

      this.pendingUtterance.push(text);
      this.handlers?.onFinal(text);
      this.armSilenceTimer();
    };

    this.recognizer.canceled = (_s, e) => {
      if (e.reason === this.sdk!.CancellationReason.Error) {
        this.handlers?.onError(
          e.errorDetails || "The microphone connection dropped. Please refresh the page."
        );
      }
    };

    // Output-only synthesizer: passing null audio config would silence it, so we
    // use the default speaker output.
    this.synthesizer = new this.sdk.SpeechSynthesizer(speechConfig);

    await new Promise<void>((resolve, reject) => {
      this.recognizer!.startContinuousRecognitionAsync(() => resolve(), (err) => reject(new Error(err)));
    });
  }

  private armSilenceTimer() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);

    this.silenceTimer = setTimeout(() => {
      if (!this.listening || this.speaking) return;

      const utterance = this.pendingUtterance.join(" ").trim();
      this.pendingUtterance = [];

      // Nothing recognised yet — keep waiting rather than submitting silence.
      if (!utterance) return;

      this.listening = false;
      this.handlers?.onTurnEnd(utterance);
    }, SILENCE_TIMEOUT_MS);
  }

  /** Speaks text through the interviewer's voice and resolves when it finishes. */
  async speak(text: string): Promise<void> {
    if (!this.synthesizer || !this.credentials || this.disposed) return;

    this.speaking = true;
    this.listening = false;
    this.clearSilenceTimer();

    // SSML lets us slow the delivery slightly, which reads as more natural than
    // the default rate for interview questions.
    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${this.credentials.locale}">
  <voice name="${this.credentials.voice}">
    <prosody rate="-4%">${escapeXml(text)}</prosody>
  </voice>
</speak>`;

    await new Promise<void>((resolve) => {
      this.synthesizer!.speakSsmlAsync(
        ssml,
        () => {
          this.speaking = false;
          this.lastSpokeEndedAt = Date.now();
          resolve();
        },
        (err) => {
          console.error("TTS failed:", err);
          this.speaking = false;
          this.lastSpokeEndedAt = Date.now();
          // A failed voice line must not stall the interview — the text is
          // already on screen, so carry on.
          resolve();
        }
      );
    });
  }

  /** 0 while the interviewer is talking, otherwise ms since it stopped. */
  interviewerQuietForMs(): number {
    return this.speaking ? 0 : Date.now() - this.lastSpokeEndedAt;
  }

  /** Opens the floor to the candidate. */
  startListening() {
    if (this.disposed) return;
    this.pendingUtterance = [];
    this.listening = true;
    this.clearSilenceTimer();
  }

  stopListening() {
    this.listening = false;
    this.clearSilenceTimer();
  }

  /** Ends the candidate's turn immediately, e.g. when they click "Done answering". */
  submitNow() {
    if (!this.listening) return;
    this.clearSilenceTimer();

    const utterance = this.pendingUtterance.join(" ").trim();
    this.pendingUtterance = [];
    this.listening = false;
    this.handlers?.onTurnEnd(utterance);
  }

  private clearSilenceTimer() {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.listening = false;
    this.clearSilenceTimer();

    try {
      if (this.recognizer) {
        await new Promise<void>((resolve) =>
          this.recognizer!.stopContinuousRecognitionAsync(
            () => resolve(),
            () => resolve()
          )
        );
        this.recognizer.close();
        this.recognizer = null;
      }
      this.synthesizer?.close();
      this.synthesizer = null;
    } catch (err) {
      console.error("Speech cleanup failed:", err);
    }
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
