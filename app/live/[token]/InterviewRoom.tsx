"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  Mic,
  PhoneOff,
  Send,
  UserCircle2,
  Volume2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { SpeechController } from "@/lib/live/speech-client";
import { VoiceMonitor } from "@/lib/live/voice-monitor";
import { useProctoring } from "./useProctoring";
import type { LiveProps } from "./LiveClient";

interface Props extends LiveProps {
  stream: MediaStream;
  onFinished: () => void;
}

interface Turn {
  id: string;
  role: "INTERVIEWER" | "CANDIDATE";
  content: string;
}

type RoomState = "connecting" | "speaking" | "listening" | "thinking" | "ending" | "error";

export default function InterviewRoom(props: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const speechRef = useRef<SpeechController | null>(null);
  const voiceMonitorRef = useRef<VoiceMonitor | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const endedRef = useRef(false);

  const [state, setState] = useState<RoomState>("connecting");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [partial, setPartial] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(props.durationMinutes * 60);
  const [error, setError] = useState<string | null>(null);
  const [voiceReady, setVoiceReady] = useState(false);
  const [typed, setTyped] = useState("");

  const { warning } = useProctoring({
    token: props.token,
    stream: props.stream,
    active: state !== "connecting" && state !== "ending",
  });

  // Mirror the camera into the preview element.
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = props.stream;
  }, [props.stream]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [turns, partial]);

  /** Ends the session, uploads the recording, and hands back to the parent. */
  const finish = useCallback(
    async (reason: "COMPLETED" | "CANDIDATE_LEFT" | "TIMED_OUT") => {
      if (endedRef.current) return;
      endedRef.current = true;
      setState("ending");

      speechRef.current?.stopListening();

      // Stop the recorder and wait for the final chunk before uploading.
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
          recorder.stop();
        });
      }

      try {
        await fetch(`/api/live/${props.token}/end`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
          keepalive: true,
        });
      } catch {
        // The server also closes stalled sessions, so a failed call here is not fatal.
      }

      if (chunksRef.current.length > 0) {
        try {
          const blob = new Blob(chunksRef.current, { type: chunksRef.current[0].type });
          const form = new FormData();
          form.append("recording", blob, "recording.webm");
          await fetch(`/api/live/${props.token}/recording`, { method: "POST", body: form });
        } catch {
          // Losing the recording must not block the candidate's exit.
        }
      }

      await voiceMonitorRef.current?.stop();
      await speechRef.current?.dispose();
      props.onFinished();
    },
    [props]
  );

  /** Sends the candidate's utterance and plays back the interviewer's reply. */
  const submitTurn = useCallback(
    async (utterance: string) => {
      setPartial("");
      setState("thinking");

      if (utterance.trim()) {
        setTurns((prev) => [
          ...prev,
          { id: `local-${Date.now()}`, role: "CANDIDATE", content: utterance },
        ]);
      }

      try {
        const res = await fetch(`/api/live/${props.token}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ utterance }),
        });

        const body = await res.json();

        if (!res.ok) {
          if (body.retryable) {
            setError(body.error);
            setState("listening");
            speechRef.current?.startListening();
            return;
          }
          setError(body.error ?? "Something went wrong.");
          setState("error");
          return;
        }

        setError(null);
        setTurns((prev) => [
          ...prev,
          { id: body.message.id, role: "INTERVIEWER", content: body.message.content },
        ]);

        setState("speaking");
        await speechRef.current?.speak(body.message.content);

        if (body.isComplete) {
          await finish("COMPLETED");
          return;
        }

        setState("listening");
        speechRef.current?.startListening();
      } catch {
        setError("Connection lost. Check your internet and try answering again.");
        setState("listening");
        speechRef.current?.startListening();
      }
    },
    [props.token, finish]
  );

  // Session bootstrap: recorder, speech, and the opening question.
  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        // Recording is best-effort — an unsupported codec must not stop the interview.
        try {
          const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
            .find((t) => MediaRecorder.isTypeSupported(t));

          if (mimeType) {
            const recorder = new MediaRecorder(props.stream, { mimeType, videoBitsPerSecond: 800_000 });
            recorder.ondataavailable = (e) => {
              if (e.data.size > 0) chunksRef.current.push(e.data);
            };
            recorder.start(5000);
            recorderRef.current = recorder;
          }
        } catch (err) {
          console.error("Recording unavailable:", err);
        }

        const startRes = await fetch(`/api/live/${props.token}/start`, { method: "POST" });
        const startBody = await startRes.json();

        if (!startRes.ok) {
          setError(startBody.error ?? "Could not start the interview.");
          setState("error");
          return;
        }
        if (cancelled) return;

        const existing: Turn[] = (startBody.messages ?? []).map(
          (m: { id: string; role: Turn["role"]; content: string }) => ({
            id: m.id,
            role: m.role,
            content: m.content,
          })
        );
        setTurns(existing);

        // Keep the countdown honest across a refresh.
        if (startBody.startedAt) {
          const elapsed = Math.floor(
            (Date.now() - new Date(startBody.startedAt).getTime()) / 1000
          );
          setSecondsLeft(Math.max(0, props.durationMinutes * 60 - elapsed));
        }

        const tokenRes = await fetch(`/api/live/${props.token}/speech-token`);
        const credentials = await tokenRes.json();

        if (!tokenRes.ok) {
          // No voice available: fall back to typed answers rather than blocking.
          setError(
            `${credentials.error} You can still complete this interview by typing your answers below.`
          );
          setVoiceReady(false);
          setState("listening");
          return;
        }

        const controller = new SpeechController();
        await controller.init(
          credentials,
          {
            onPartial: setPartial,
            onFinal: () => {},
            onTurnEnd: (utterance) => void submitTurn(utterance),
            onError: (message) => setError(message),
          },
          props.stream
        );

        if (cancelled) {
          await controller.dispose();
          return;
        }

        speechRef.current = controller;
        setVoiceReady(true);

        // Second-voice detection runs alongside, never in the interview's way.
        const monitor = new VoiceMonitor({
          token: props.token,
          interviewerQuietForMs: () => controller.interviewerQuietForMs(),
        });
        voiceMonitorRef.current = monitor;
        monitor.start(credentials, props.stream).catch((err) => {
          console.error("Voice monitor unavailable:", err);
        });

        const lastTurn = existing[existing.length - 1];
        if (lastTurn?.role === "INTERVIEWER") {
          setState("speaking");
          await controller.speak(lastTurn.content);
        }

        setState("listening");
        controller.startListening();
      } catch (err) {
        console.error("Interview bootstrap failed:", err);
        if (!cancelled) {
          setError("Could not connect to the interview. Please refresh the page.");
          setState("error");
        }
      }
    }

    void boot();

    return () => {
      cancelled = true;
      void speechRef.current?.dispose();
      void voiceMonitorRef.current?.stop();
    };
    // Bootstrap runs exactly once for the life of the room.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown, with an automatic wrap-up once the round's time is spent.
  useEffect(() => {
    if (state === "connecting" || state === "ending" || state === "error") return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void finish("TIMED_OUT");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [state, finish]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const lowTime = secondsLeft < 120;

  const statusLabel: Record<RoomState, string> = {
    connecting: "Connecting…",
    speaking: `${props.interviewerName} is speaking`,
    listening: "Listening — go ahead",
    thinking: `${props.interviewerName} is thinking`,
    ending: "Wrapping up…",
    error: "Interrupted",
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="font-semibold text-slate-900 text-sm truncate">{props.roundName}</div>
          <div className="text-xs text-slate-400 truncate">
            {props.jobTitle} · {props.orgName}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={cn(
              "rounded-lg px-3 py-1.5 font-mono text-sm font-semibold tabular-nums",
              lowTime ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-700"
            )}
          >
            {minutes}:{String(seconds).padStart(2, "0")}
          </div>
          <button
            onClick={() => {
              if (confirm("End the interview now? You will not be able to rejoin.")) {
                void finish("CANDIDATE_LEFT");
              }
            }}
            disabled={state === "ending"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            <PhoneOff size={14} /> End call
          </button>
        </div>
      </header>

      <div className="flex-1 grid lg:grid-cols-5 gap-4 p-4 max-w-7xl mx-auto w-full">
        <div className="lg:col-span-2 space-y-4">
          <div className="card overflow-hidden">
            <div className="relative aspect-video bg-slate-900">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
              <div className="absolute bottom-2 left-2 rounded bg-slate-900/70 px-2 py-0.5 text-xs text-white">
                {props.candidateName}
              </div>
              {state === "listening" && (
                <div className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
                  <Mic size={11} /> Live
                </div>
              )}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "w-11 h-11 rounded-full flex items-center justify-center overflow-hidden shrink-0 transition-shadow",
                  state === "speaking" && "ring-4 ring-indigo-200"
                )}
              >
                {props.interviewerAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={props.interviewerAvatarUrl}
                    alt={props.interviewerName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-indigo-50 flex items-center justify-center">
                    <UserCircle2 size={22} className="text-indigo-500" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 text-sm">{props.interviewerName}</div>
                <div
                  className={cn(
                    "text-xs flex items-center gap-1.5",
                    state === "listening" ? "text-emerald-600" : "text-slate-400"
                  )}
                >
                  {state === "speaking" && <Volume2 size={11} />}
                  {state === "thinking" && <Loader2 size={11} className="animate-spin" />}
                  {statusLabel[state]}
                </div>
              </div>
            </div>
          </div>

          {warning && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex gap-2.5 animate-fade-in">
              <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-900 leading-relaxed">{warning}</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex gap-2.5">
              <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
              <p className="text-xs text-red-900 leading-relaxed">{error}</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 card flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Interview chat</h2>
            <span className="text-xs text-slate-400">{turns.length} messages</span>
          </div>

          <div
            ref={transcriptRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin min-h-[340px] max-h-[calc(100vh-320px)]"
          >
            {turns.length === 0 && state === "connecting" && (
              <div className="h-full flex flex-col items-center justify-center text-center">
                <Loader2 size={22} className="text-slate-300 animate-spin mb-2" />
                <p className="text-sm text-slate-400">Connecting you to {props.interviewerName}…</p>
              </div>
            )}

            {turns.map((turn) => {
              const isCandidate = turn.role === "CANDIDATE";
              return (
                <div
                  key={turn.id}
                  className={cn("flex", isCandidate ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                      isCandidate
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-800"
                    )}
                  >
                    {turn.content}
                  </div>
                </div>
              );
            })}

            {partial && (
              <div className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl bg-indigo-600/40 px-4 py-2.5 text-sm text-white italic">
                  {partial}
                </div>
              </div>
            )}

            {state === "thinking" && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-100 px-4 py-3 flex gap-1">
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 p-3">
            {voiceReady ? (
              <div className="flex items-center gap-3">
                <p className="flex-1 text-xs text-slate-400">
                  {state === "listening"
                    ? "Speak your answer — we'll move on automatically when you pause."
                    : state === "speaking"
                      ? `Listen to ${props.interviewerName}…`
                      : ""}
                </p>
                <button
                  onClick={() => speechRef.current?.submitNow()}
                  disabled={state !== "listening"}
                  className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                >
                  <Send size={13} /> Done answering
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!typed.trim() || state !== "listening") return;
                  const value = typed;
                  setTyped("");
                  void submitTurn(value);
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Type your answer…"
                  disabled={state !== "listening"}
                  className="input text-sm py-2"
                />
                <button
                  type="submit"
                  disabled={!typed.trim() || state !== "listening"}
                  className="btn-primary text-sm py-2 shrink-0"
                >
                  <Send size={14} /> Send
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
