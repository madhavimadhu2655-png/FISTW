"use client";

import { useEffect, useRef } from "react";
import { CallSnapshot } from "@/hooks/useCall";

interface Props {
  call: CallSnapshot;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

export function CallOverlay({ call, onAccept, onReject, onEnd, onToggleMute, onToggleCamera }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = call.localStream;
  }, [call.localStream]);

  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = call.remoteStream;
  }, [call.remoteStream]);

  if (call.status === "idle") return null;

  // Incoming call — ringer
  if (call.status === "ringing-incoming") {
    return (
      <div className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center gap-6">
        <div className="w-20 h-20 rounded-full bg-signal-500/20 text-signal-400 flex items-center justify-center text-3xl font-display animate-pulse">
          {call.otherUser?.displayName.charAt(0).toUpperCase()}
        </div>
        <div className="text-center">
          <p className="text-white text-lg font-medium">{call.otherUser?.displayName}</p>
          <p className="text-mist-500 text-sm">Incoming {call.callType} call…</p>
        </div>
        <div className="flex gap-4">
          <button
            onClick={onReject}
            className="px-6 py-3 rounded-full bg-red-600 hover:bg-red-700 text-white font-medium transition-colors"
          >
            Decline
          </button>
          <button
            onClick={onAccept}
            className="px-6 py-3 rounded-full bg-green-600 hover:bg-green-700 text-white font-medium transition-colors"
          >
            Accept
          </button>
        </div>
      </div>
    );
  }

  // Outgoing / connecting / in-call — the call screen
  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col">
      <div className="flex-1 relative flex items-center justify-center">
        {call.callType === "video" && call.remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="w-24 h-24 rounded-full bg-signal-500/20 text-signal-400 flex items-center justify-center text-4xl font-display">
              {call.otherUser?.displayName.charAt(0).toUpperCase()}
            </div>
            <p className="text-white text-lg font-medium">{call.otherUser?.displayName}</p>
            <p className="text-mist-500 text-sm capitalize">
              {call.status === "ringing-outgoing" ? "Ringing…" : call.status === "connecting" ? "Connecting…" : "In call"}
            </p>
          </div>
        )}

        {call.callType === "video" && call.localStream && (
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="absolute bottom-4 right-4 w-32 h-44 object-cover rounded-lg border border-ink-700"
          />
        )}
      </div>

      <div className="flex items-center justify-center gap-4 py-6 bg-ink-950/80">
        {call.localStream && (
          <button
            onClick={onToggleMute}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              call.muted ? "bg-white text-ink-950" : "bg-ink-700 text-white hover:bg-ink-600"
            }`}
            aria-label={call.muted ? "Unmute" : "Mute"}
          >
            {call.muted ? "🔇" : "🎙️"}
          </button>
        )}
        {call.callType === "video" && call.localStream && (
          <button
            onClick={onToggleCamera}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              call.cameraOff ? "bg-white text-ink-950" : "bg-ink-700 text-white hover:bg-ink-600"
            }`}
            aria-label={call.cameraOff ? "Turn camera on" : "Turn camera off"}
          >
            {call.cameraOff ? "📷" : "🎥"}
          </button>
        )}
        <button
          onClick={onEnd}
          className="w-12 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
          aria-label="End call"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
