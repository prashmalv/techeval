"use client";

import { useEffect, useRef, useState } from "react";

interface Options {
  token: string;
  stream: MediaStream;
  /** Proctoring only runs while the interview is actually in progress. */
  active: boolean;
}

/** How often a webcam frame goes to the vision model. */
const FRAME_INTERVAL_MS = 25_000;

/** How long a warning stays on screen before fading. */
const WARNING_TTL_MS = 8_000;

/**
 * Client-side proctoring.
 *
 * Two independent signals:
 *  - Browser events the page can observe directly (tab switch, focus loss).
 *  - Periodic webcam frames sent to the server for vision analysis.
 *
 * Everything here is best-effort by design. Proctoring failures are logged
 * server-side but never interrupt the candidate — a monitoring hiccup must not
 * cost someone their interview.
 */
export function useProctoring({ token, stream, active }: Options) {
  const [warning, setWarning] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  function showWarning(message: string) {
    setWarning(message);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    warningTimerRef.current = setTimeout(() => setWarning(null), WARNING_TTL_MS);
  }

  // Browser-observable events: leaving the tab or the window losing focus.
  useEffect(() => {
    if (!active) return;

    async function report(type: string, detail: string) {
      try {
        await fetch(`/api/live/${token}/proctor`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, detail }),
          keepalive: true,
        });
      } catch {
        // Nothing useful to do client-side; the server keeps its own record.
      }
    }

    const onVisibility = () => {
      if (document.hidden) {
        void report("TAB_SWITCH", "Candidate switched away from the interview tab");
        showWarning(
          "Please stay on this tab. Switching away during the interview is recorded in your report."
        );
      }
    };

    const onBlur = () => {
      // A hidden document already fired TAB_SWITCH; don't double-count it.
      if (document.hidden) return;
      void report("WINDOW_BLUR", "Interview window lost focus");
    };

    const onCopyPaste = (e: ClipboardEvent) => {
      void report("COPY_PASTE", `Clipboard ${e.type} detected`);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("copy", onCopyPaste);
    document.addEventListener("paste", onCopyPaste);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("copy", onCopyPaste);
      document.removeEventListener("paste", onCopyPaste);
    };
  }, [active, token]);

  // Periodic webcam frame capture for vision analysis.
  useEffect(() => {
    if (!active) return;

    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    const playPromise = video.play().catch(() => {
      // Autoplay refusal here only disables frame capture, not the interview.
    });

    if (!canvasRef.current) canvasRef.current = document.createElement("canvas");
    const canvas = canvasRef.current;

    let inFlight = false;
    let firstCapture = true;

    async function captureFrame() {
      // Skip if the previous upload is still going — better a gap than a queue.
      if (!activeRef.current || inFlight) return;
      if (video.videoWidth === 0) return;

      inFlight = true;
      try {
        // 640px wide is plenty for counting faces and keeps the upload small.
        const scale = 640 / video.videoWidth;
        canvas.width = 640;
        canvas.height = Math.round(video.videoHeight * scale);

        const context = canvas.getContext("2d");
        if (!context) return;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/jpeg", 0.7)
        );
        if (!blob) return;

        const form = new FormData();
        form.append("frame", blob, "frame.jpg");
        // The first frame is always kept, so every report has a baseline shot.
        form.append("periodic", String(firstCapture));
        firstCapture = false;

        const res = await fetch(`/api/live/${token}/proctor`, { method: "POST", body: form });
        const body = await res.json();

        const first = body?.warnings?.[0];
        if (first?.message) showWarning(first.message);
      } catch {
        // Silent by design.
      } finally {
        inFlight = false;
      }
    }

    // First capture shortly after joining, then on a fixed cadence.
    const initial = setTimeout(() => void captureFrame(), 6_000);
    const interval = setInterval(() => void captureFrame(), FRAME_INTERVAL_MS);

    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      void playPromise;
      video.srcObject = null;
    };
  }, [active, stream, token]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    };
  }, []);

  return { warning };
}
