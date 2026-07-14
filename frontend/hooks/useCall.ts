import { useCallback, useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/lib/auth-store";

type CallType = "audio" | "video";
type CallStatus = "idle" | "ringing-outgoing" | "ringing-incoming" | "connecting" | "in-call";

interface CallerInfo {
  id: string;
  username: string;
  displayName: string;
}

export interface CallSnapshot {
  status: CallStatus;
  callType: CallType | null;
  conversationId: string | null;
  otherUser: CallerInfo | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
}

// Public STUN only — works for most home/office NATs. Symmetric NATs and
// some corporate firewalls will need a TURN server (e.g. coturn, or a
// managed one) added here before calls will connect reliably for everyone.
const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function useCall() {
  const { accessToken } = useAuthStore();

  const [snapshot, setSnapshot] = useState<CallSnapshot>({
    status: "idle",
    callType: null,
    conversationId: null,
    otherUser: null,
    localStream: null,
    remoteStream: null,
    muted: false,
    cameraOff: false,
  });

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSet = useRef(false);

  function patch(update: Partial<CallSnapshot>) {
    setSnapshot((prev) => ({ ...prev, ...update }));
  }

  function cleanup() {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteDescSet.current = false;
    pendingCandidates.current = [];
    setSnapshot({
      status: "idle",
      callType: null,
      conversationId: null,
      otherUser: null,
      localStream: null,
      remoteStream: null,
      muted: false,
      cameraOff: false,
    });
  }

  function createPeerConnection(conversationId: string, token: string) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        getSocket(token).emit("webrtc:ice-candidate", {
          conversationId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (e) => {
      patch({ remoteStream: e.streams[0] });
    };

    pcRef.current = pc;
    return pc;
  }

  async function getLocalMedia(callType: CallType): Promise<MediaStream> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === "video" ? { width: 640, height: 480 } : false,
    });
    localStreamRef.current = stream;
    return stream;
  }

  const startCall = useCallback(
    async (conversationId: string, callType: CallType, otherUser: CallerInfo) => {
      if (!accessToken) return;
      patch({ status: "ringing-outgoing", callType, conversationId, otherUser });
      getSocket(accessToken).emit("call:invite", { conversationId, callType });
    },
    [accessToken]
  );

  const acceptCall = useCallback(async () => {
    if (!accessToken || !snapshot.conversationId || !snapshot.callType) return;
    try {
      const stream = await getLocalMedia(snapshot.callType);
      patch({ localStream: stream, status: "connecting" });
      const pc = createPeerConnection(snapshot.conversationId, accessToken);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      getSocket(accessToken).emit("call:accept", { conversationId: snapshot.conversationId });
    } catch (err) {
      console.error("Could not access camera/mic:", err);
      cleanup();
    }
  }, [accessToken, snapshot.conversationId, snapshot.callType]);

  const rejectCall = useCallback(() => {
    if (accessToken && snapshot.conversationId) {
      getSocket(accessToken).emit("call:reject", { conversationId: snapshot.conversationId });
    }
    cleanup();
  }, [accessToken, snapshot.conversationId]);

  const endCall = useCallback(() => {
    if (accessToken && snapshot.conversationId) {
      getSocket(accessToken).emit("call:end", { conversationId: snapshot.conversationId });
    }
    cleanup();
  }, [accessToken, snapshot.conversationId]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nowMuted = !snapshot.muted;
    stream.getAudioTracks().forEach((t) => (t.enabled = !nowMuted));
    patch({ muted: nowMuted });
  }, [snapshot.muted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nowOff = !snapshot.cameraOff;
    stream.getVideoTracks().forEach((t) => (t.enabled = !nowOff));
    patch({ cameraOff: nowOff });
  }, [snapshot.cameraOff]);

  // Wire up socket listeners once we have a token
  useEffect(() => {
    if (!accessToken) return;
    const socket = getSocket(accessToken);

    socket.on("call:invite", (payload: { conversationId: string; callType: CallType; caller: CallerInfo }) => {
      // Busy handling kept simple for this phase: a second incoming call
      // while one is active is ignored rather than queued.
      setSnapshot((prev) => {
        if (prev.status !== "idle") return prev;
        return {
          status: "ringing-incoming",
          callType: payload.callType,
          conversationId: payload.conversationId,
          otherUser: payload.caller,
          localStream: null,
          remoteStream: null,
          muted: false,
          cameraOff: false,
        };
      });
    });

    socket.on("call:accept", () => {
      // We're the caller; the callee just accepted — start the offer flow.
      setSnapshot((prev) => {
        if (prev.status !== "ringing-outgoing" || !prev.conversationId || !prev.callType) return prev;
        const conversationId = prev.conversationId;
        const callType = prev.callType;
        (async () => {
          try {
            const stream = await getLocalMedia(callType);
            patch({ localStream: stream, status: "connecting" });
            const pc = createPeerConnection(conversationId, accessToken);
            stream.getTracks().forEach((track) => pc.addTrack(track, stream));
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            getSocket(accessToken).emit("webrtc:offer", { conversationId, sdp: offer });
          } catch (err) {
            console.error("Failed to start media after acceptance:", err);
            cleanup();
          }
        })();
        return { ...prev, status: "connecting" };
      });
    });

    socket.on("call:reject", () => cleanup());
    socket.on("call:end", () => cleanup());

    socket.on("webrtc:offer", async (payload: { conversationId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      remoteDescSet.current = true;
      for (const c of pendingCandidates.current) await pc.addIceCandidate(new RTCIceCandidate(c));
      pendingCandidates.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      getSocket(accessToken).emit("webrtc:answer", { conversationId: payload.conversationId, sdp: answer });
    });

    socket.on("webrtc:answer", async (payload: { sdp: RTCSessionDescriptionInit }) => {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      remoteDescSet.current = true;
      for (const c of pendingCandidates.current) await pc.addIceCandidate(new RTCIceCandidate(c));
      pendingCandidates.current = [];
    });

    socket.on("webrtc:ice-candidate", async (payload: { candidate: RTCIceCandidateInit }) => {
      const pc = pcRef.current;
      if (!pc || !remoteDescSet.current) {
        pendingCandidates.current.push(payload.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch (err) {
        console.error("Failed to add ICE candidate:", err);
      }
    });

    return () => {
      socket.off("call:invite");
      socket.off("call:accept");
      socket.off("call:reject");
      socket.off("call:end");
      socket.off("webrtc:offer");
      socket.off("webrtc:answer");
      socket.off("webrtc:ice-candidate");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  return { snapshot, startCall, acceptCall, rejectCall, endCall, toggleMute, toggleCamera };
}
