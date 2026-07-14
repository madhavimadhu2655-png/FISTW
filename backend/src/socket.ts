import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { verifyAccessToken } from "./lib/jwt";
import { prisma } from "./lib/prisma";
import { createNotification, registerSocketServer } from "./lib/notifications";

export function attachSocketServer(httpServer: HttpServer, corsOrigin: string) {
  const io = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
  });
  registerSocketServer(io);

  // Authenticate every socket connection via JWT access token
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error("Missing auth token"));
    try {
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      socket.data.username = payload.username;
      next();
    } catch {
      next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    const userId: string = socket.data.userId;
    // Personal room so notifications and other user-targeted events can
    // reach this user regardless of which conversation rooms they're in.
    socket.join(`user:${userId}`);

    socket.on("conversation:join", async (conversationId: string) => {
      const membership = await prisma.conversationParticipant.findFirst({
        where: { conversationId, userId },
      });
      if (!membership) return; // silently ignore unauthorized join
      socket.join(conversationId);
    });

    socket.on("conversation:leave", (conversationId: string) => {
      socket.leave(conversationId);
    });

    socket.on("message:send", async (payload: { conversationId: string; content: string }) => {
      const { conversationId, content } = payload;
      if (!content || !content.trim()) return;

      const membership = await prisma.conversationParticipant.findFirst({
        where: { conversationId, userId },
      });
      if (!membership) return;

      const message = await prisma.message.create({
        data: { conversationId, senderId: userId, content: content.trim() },
        include: { sender: { select: { id: true, username: true, displayName: true } } },
      });

      io.to(conversationId).emit("message:new", message);

      // Notify other participants who aren't actively in the room. Cheap
      // approach for this phase: notify everyone but the sender; a read
      // receipt / "currently viewing" system can suppress this later.
      const others = await prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: userId } },
        select: { userId: true },
      });
      for (const p of others) {
        await createNotification({
          recipientId: p.userId,
          actorId: userId,
          type: "NEW_MESSAGE",
          message: `${message.sender.displayName} sent a message`,
          conversationId,
        });
      }
    });

    socket.on("typing:start", (conversationId: string) => {
      socket.to(conversationId).emit("typing:start", { userId, conversationId });
    });

    socket.on("typing:stop", (conversationId: string) => {
      socket.to(conversationId).emit("typing:stop", { userId, conversationId });
    });

    // --- Call signaling (1:1 only in this phase — see README) ---
    // These events are pure relays: the server never touches SDP/ICE
    // payloads. Delivered via each participant's personal `user:{id}` room
    // (not the conversation room) so a call rings even if the callee
    // hasn't opened that chat thread yet. Membership is still checked so
    // calls can't be forced into conversations the caller isn't part of.

    async function relayToOtherParticipants(conversationId: string, event: string, payload: object) {
      const others = await prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: userId } },
        select: { userId: true },
      });
      for (const p of others) {
        io.to(`user:${p.userId}`).emit(event, payload);
      }
    }

    socket.on("call:invite", async (payload: { conversationId: string; callType: "audio" | "video" }) => {
      const membership = await prisma.conversationParticipant.findFirst({
        where: { conversationId: payload.conversationId, userId },
      });
      if (!membership) return;
      const caller = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, displayName: true },
      });
      await relayToOtherParticipants(payload.conversationId, "call:invite", {
        conversationId: payload.conversationId,
        callType: payload.callType,
        caller,
      });
    });

    socket.on("call:accept", (payload: { conversationId: string }) => {
      relayToOtherParticipants(payload.conversationId, "call:accept", {
        conversationId: payload.conversationId,
        userId,
      });
    });

    socket.on("call:reject", (payload: { conversationId: string }) => {
      relayToOtherParticipants(payload.conversationId, "call:reject", {
        conversationId: payload.conversationId,
        userId,
      });
    });

    socket.on("call:end", (payload: { conversationId: string }) => {
      relayToOtherParticipants(payload.conversationId, "call:end", { conversationId: payload.conversationId, userId });
    });

    socket.on("webrtc:offer", (payload: { conversationId: string; sdp: any }) => {
      relayToOtherParticipants(payload.conversationId, "webrtc:offer", payload);
    });

    socket.on("webrtc:answer", (payload: { conversationId: string; sdp: any }) => {
      relayToOtherParticipants(payload.conversationId, "webrtc:answer", payload);
    });

    socket.on("webrtc:ice-candidate", (payload: { conversationId: string; candidate: any }) => {
      relayToOtherParticipants(payload.conversationId, "webrtc:ice-candidate", payload);
    });
  });

  return io;
}
