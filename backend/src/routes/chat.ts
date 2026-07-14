import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { createNotification } from "../lib/notifications";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const chatRouter = Router();

// List conversations for the current user, with last message preview
chatRouter.get("/conversations", requireAuth, async (req: AuthedRequest, res) => {
  const conversations = await prisma.conversation.findMany({
    where: { participants: { some: { userId: req.userId } } },
    include: {
      participants: {
        include: { user: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
      },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });

  return res.json({
    conversations: conversations.map((c) => ({
      id: c.id,
      isGroup: c.isGroup,
      name: c.name,
      participants: c.participants.map((p) => p.user).filter((u) => u.id !== req.userId),
      lastMessage: c.messages[0] ?? null,
    })),
  });
});

const startSchema = z.object({
  usernames: z.array(z.string()).min(1).max(49), // +self = up to 50 in a group
  groupName: z.string().min(1).max(60).optional(),
});

// Start (or reuse) a 1:1 conversation, or create a new group conversation.
// One username with no groupName -> 1:1 (reused if it already exists).
// Multiple usernames, or a groupName provided -> always a new group.
chatRouter.post("/conversations", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { usernames, groupName } = parsed.data;

  const others = await prisma.user.findMany({ where: { username: { in: usernames } } });
  if (others.length !== usernames.length) {
    return res.status(404).json({ error: "One or more usernames not found" });
  }
  if (others.some((u) => u.id === req.userId)) {
    return res.status(400).json({ error: "Cannot include yourself in the participant list" });
  }

  const isGroup = others.length > 1 || Boolean(groupName);

  if (!isGroup) {
    const other = others[0];
    const existing = await prisma.conversation.findFirst({
      where: {
        isGroup: false,
        AND: [
          { participants: { some: { userId: req.userId } } },
          { participants: { some: { userId: other.id } } },
        ],
      },
    });
    if (existing) return res.json({ conversationId: existing.id, isGroup: false });
  }

  const conversation = await prisma.conversation.create({
    data: {
      isGroup,
      name: isGroup ? groupName ?? null : null,
      participants: {
        create: [{ userId: req.userId! }, ...others.map((u) => ({ userId: u.id }))],
      },
    },
  });

  if (isGroup) {
    const actor = await prisma.user.findUnique({ where: { id: req.userId! }, select: { displayName: true } });
    for (const u of others) {
      await createNotification({
        recipientId: u.id,
        actorId: req.userId!,
        type: "GROUP_INVITE",
        message: `${actor?.displayName ?? "Someone"} added you to ${groupName || "a group"}`,
        conversationId: conversation.id,
      });
    }
  }

  return res.status(201).json({ conversationId: conversation.id, isGroup });
});

// Message history for a conversation (must be a participant)
chatRouter.get("/conversations/:id/messages", requireAuth, async (req: AuthedRequest, res) => {
  const membership = await prisma.conversationParticipant.findFirst({
    where: { conversationId: req.params.id, userId: req.userId },
  });
  if (!membership) return res.status(403).json({ error: "Not a participant" });

  const messages = await prisma.message.findMany({
    where: { conversationId: req.params.id },
    orderBy: { createdAt: "asc" },
    include: { sender: { select: { id: true, username: true, displayName: true } } },
  });
  return res.json({ messages });
});
