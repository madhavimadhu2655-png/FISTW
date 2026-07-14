import { prisma } from "./prisma";
import type { Server } from "socket.io";

let ioRef: Server | null = null;

// Called once from index.ts after the socket server is created, so this
// module can push real-time notifications without a circular import.
export function registerSocketServer(io: Server) {
  ioRef = io;
}

interface CreateNotificationInput {
  recipientId: string;
  actorId: string;
  type: "LIKE" | "GROUP_INVITE" | "NEW_MESSAGE" | "TIP" | "NEW_MEMBER";
  message: string;
  postId?: string;
  conversationId?: string;
}

export async function createNotification(input: CreateNotificationInput) {
  // Don't notify yourself (e.g. liking your own post)
  if (input.recipientId === input.actorId) return null;

  const notification = await prisma.notification.create({
    data: input,
    include: { actor: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  });

  ioRef?.to(`user:${input.recipientId}`).emit("notification:new", notification);
  return notification;
}
