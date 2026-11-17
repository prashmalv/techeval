"use client";

import { useState } from "react";
import PreFlight from "./PreFlight";
import InterviewRoom from "./InterviewRoom";
import Completed from "./Completed";

export interface LiveProps {
  token: string;
  alreadyStarted: boolean;
  candidateName: string;
  orgName: string;
  jobTitle: string;
  roundName: string;
  durationMinutes: number;
  scheduledAt: string;
  interviewerName: string;
  interviewerHeadline: string;
  interviewerAvatarUrl: string | null;
  formattedSlot: string;
}

type Phase = "preflight" | "interview" | "done";

export default function LiveClient(props: LiveProps) {
  const [phase, setPhase] = useState<Phase>("preflight");
  const [stream, setStream] = useState<MediaStream | null>(null);

  if (phase === "done") {
    return <Completed token={props.token} candidateName={props.candidateName} orgName={props.orgName} />;
  }

  if (phase === "interview" && stream) {
    return (
      <InterviewRoom
        {...props}
        stream={stream}
        onFinished={() => {
          stream.getTracks().forEach((t) => t.stop());
          setPhase("done");
        }}
      />
    );
  }

  return (
    <PreFlight
      {...props}
      onReady={(mediaStream) => {
        setStream(mediaStream);
        setPhase("interview");
      }}
    />
  );
}
