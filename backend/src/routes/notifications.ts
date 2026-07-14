import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const notificationsRouter = Router();

notificationsRouter.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const limit = Math.min(Number(req.query.limit) || 30, 100);

  const notifications = await prisma.notification.findMany({
    where: { recipientId: req.userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { actor: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  });

  const unreadCount = await prisma.notification.count({
    where: { recipientId: req.userId, read: false },
  });

  return res.json({ notifications, unreadCount });
});

notificationsRouter.post("/read-all", requireAuth, async (req: AuthedRequest, res) => {
  await prisma.notification.updateMany({
    where: { recipientId: req.userId, read: false },
    data: { read: true },
  });
  return res.status(204).send();
});

notificationsRouter.post("/:id/read", requireAuth, async (req: AuthedRequest, res) => {
  await prisma.notification.updateMany({
    where: { id: req.params.id, recipientId: req.userId },
    data: { read: true },
  });
  return res.status(204).send();
});
