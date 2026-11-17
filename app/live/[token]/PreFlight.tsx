"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  MonitorSmartphone,
  ShieldCheck,
  UserCircle2,
} from "lucide-react";
import type { LiveProps } from "./LiveClient";

interface Props extends LiveProps {
  onReady: (stream: MediaStream) => void;
}

type PermissionState = "idle" | "requesting" | "granted" | "denied";

export default function PreFlight(props: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  /** Set once the stream belongs to the interview room, so cleanup leaves it alone. */
  const handedOffRef = useRef(false);

  const [permission, setPermission] = useState<PermissionState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [consented, setConsented] = useState(false);
  const [starting, setStarting] = useState(false);

  // Release the preview stream only if the candidate never got as far as
  // starting. Once handed to the interview room, that room owns it — stopping
  // the tracks here would kill the camera the moment this screen unmounts.
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (handedOffRef.current) return;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function requestDevices() {
    setPermission("requesting");
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: { echoCancellation: true, noiseSuppression: true },
      });

      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;

      startMicMeter(stream);
      setPermission("granted");
    } catch (err) {
      setPermission("denied");
      const name = err instanceof DOMException ? err.name : "";

      setError(
        name === "NotAllowedError"
          ? "Camera and microphone access was blocked. Click the camera icon in your browser's address bar, allow access, then refresh this page."
          : name === "NotFoundError"
            ? "No camera or microphone was found. Connect one and refresh this page."
            : name === "NotReadableError"
              ? "Your camera or microphone is being used by another app. Close it (Zoom, Meet, Teams) and refresh."
              : "Could not access your camera and microphone. Please check your browser settings and refresh."
      );
    }
  }

  /** Simple level meter so the candidate can confirm the mic is actually picking them up. */
  function startMicMeter(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioContext = new AudioCtx();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const average = data.reduce((sum, v) => sum + v, 0) / data.length;
        setMicLevel(Math.min(100, (average / 128) * 100));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // A missing AudioContext only costs us the meter, not the interview.
    }
  }

  function start() {
    if (!streamRef.current) return;
    setStarting(true);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    handedOffRef.current = true;
    props.onReady(streamRef.current);
  }

  const micWorking = micLevel > 4;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-2.5 mb-7">
          <Image
            src="/rlai-logo.png"
            alt="RLAI"
            width={64}
            height={33}
            className="object-contain"
            unoptimized
          />
          <div>
            <div className="text-sm font-bold text-slate-900 leading-none">AI Interviewer</div>
            <div className="text-xs text-slate-400 mt-0.5">by RLAI TechEval</div>
          </div>
        </div>

        <div className="grid lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3">
            <div className="card overflow-hidden">
              <div className="relative aspect-video bg-slate-900">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                {permission !== "granted" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                    {permission === "requesting" ? (
                      <>
                        <Loader2 size={30} className="text-white/70 animate-spin mb-3" />
                        <p className="text-white/80 text-sm">
                          Waiting for camera and microphone permission…
                        </p>
                      </>
                    ) : (
                      <>
                        <Camera size={30} className="text-white/40 mb-3" />
                        <p className="text-white/70 text-sm max-w-xs">
                          We need your camera and microphone for this interview.
                        </p>
                        <button
                          onClick={requestDevices}
                          className="mt-4 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                        >
                          {permission === "denied" ? "Try again" : "Allow access"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {permission === "granted" && (
                <div className="p-4 space-y-3">
                  <Check ok label="Camera is working" icon={Camera} />
                  <div>
                    <Check
                      ok={micWorking}
                      label={micWorking ? "Microphone is working" : "Say something to test your mic"}
                      icon={Mic}
                    />
                    <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
                        style={{ width: `${micLevel}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex gap-2.5">
                <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
                <p className="text-sm text-red-900">{error}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-2 space-y-5">
            <div className="card p-5">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                <div className="w-11 h-11 rounded-full bg-indigo-50 flex items-center justify-center overflow-hidden shrink-0">
                  {props.interviewerAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={props.interviewerAvatarUrl}
                      alt={props.interviewerName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserCircle2 size={22} className="text-indigo-500" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 text-sm">
                    {props.interviewerName}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {props.interviewerHeadline}
                  </div>
                </div>
              </div>

              <dl className="pt-4 space-y-2.5 text-sm">
                <Row label="Candidate" value={props.candidateName} />
                <Row label="Role" value={props.jobTitle} />
                <Row label="Round" value={props.roundName} />
                <Row label="Duration" value={`about ${props.durationMinutes} minutes`} />
                <Row label="Scheduled" value={props.formattedSlot} />
                <Row label="Company" value={props.orgName} />
              </dl>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2 mb-3">
                <ShieldCheck size={15} className="text-indigo-500" /> Before you begin
              </h2>
              <ul className="space-y-2 text-xs text-slate-600">
                <Tip icon={MonitorSmartphone}>
                  Sit alone in a quiet, well-lit room with your face clearly in frame.
                </Tip>
                <Tip icon={Mic}>
                  Speak your answers naturally. {props.interviewerName} will ask follow-up
                  questions, just like a real interview.
                </Tip>
                <Tip icon={Camera}>
                  This session is recorded and monitored. A photo is taken at the start to confirm
                  your identity throughout. Another person on camera, a second voice (including
                  someone prompting you), or switching tabs is flagged in your report.
                </Tip>
              </ul>

              <label className="flex items-start gap-2.5 mt-4 pt-4 border-t border-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(e) => setConsented(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  I understand this interview is recorded and monitored, and I confirm I am taking
                  it myself without assistance.
                </span>
              </label>
            </div>

            <button
              onClick={start}
              disabled={permission !== "granted" || !consented || starting}
              className="btn-primary w-full py-3"
            >
              {starting ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Connecting…
                </>
              ) : (
                "Start interview"
              )}
            </button>

            {permission === "granted" && !consented && (
              <p className="text-xs text-center text-slate-400 -mt-2">
                Tick the box above to continue.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-slate-400 shrink-0">{label}</dt>
      <dd className="text-slate-800 text-right">{value}</dd>
    </div>
  );
}

function Check({
  ok,
  label,
  icon: Icon,
}: {
  ok: boolean;
  label: string;
  icon: typeof Camera;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      {ok ? (
        <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
      ) : (
        <Icon size={15} className="text-slate-300 shrink-0" />
      )}
      <span className={ok ? "text-slate-700" : "text-slate-400"}>{label}</span>
    </div>
  );
}

function Tip({ icon: Icon, children }: { icon: typeof Camera; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Icon size={13} className="text-slate-400 shrink-0 mt-0.5" />
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}
