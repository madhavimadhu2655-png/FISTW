import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { logAudit } from "../lib/audit";
import { AuthedRequest, requireAuth, requireAdmin } from "../middleware/auth";

export const adminRouter = Router();

// Every route below requires both a valid session AND isAdmin=true.
adminRouter.use(requireAuth, requireAdmin);

// --- Dashboard stats ---

adminRouter.get("/stats", async (_req, res) => {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [userCount, postCount, messageCount, activeToday, openReports, tipTotalAgg] = await Promise.all([
    prisma.user.count(),
    prisma.post.count(),
    prisma.message.count(),
    prisma.user.count({
      where: {
        OR: [
          { posts: { some: { createdAt: { gte: since24h } } } },
          { messagesSent: { some: { createdAt: { gte: since24h } } } },
        ],
      },
    }),
    prisma.report.count({ where: { status: "OPEN" } }),
    prisma.tip.aggregate({ where: { status: "SUCCEEDED" }, _sum: { amountCents: true } }),
  ]);

  return res.json({
    userCount,
    postCount,
    messageCount,
    activeToday,
    openReports,
    totalTipsCents: tipTotalAgg._sum.amountCents ?? 0,
  });
});

// --- User management ---

adminRouter.get("/users", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q : undefined;
  const limit = Math.min(Number(req.query.limit) || 30, 100);

  const users = await prisma.user.findMany({
    where: q
      ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      isAdmin: true,
      banned: true,
      createdAt: true,
      _count: { select: { posts: true } },
    },
  });

  return res.json({ users });
});

adminRouter.post("/users/:id/ban", async (req: AuthedRequest, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ error: "User not found" });
  if (target.isAdmin) return res.status(400).json({ error: "Cannot ban another admin" });

  const updated = await prisma.user.update({ where: { id: target.id }, data: { banned: true } });
  await prisma.refreshToken.deleteMany({ where: { userId: target.id } }); // force sign-out everywhere
  await logAudit({ actorId: req.userId!, action: "user.ban", targetType: "User", targetId: target.id });

  return res.json({ user: { id: updated.id, banned: updated.banned } });
});

adminRouter.post("/users/:id/unban", async (req: AuthedRequest, res) => {
  const updated = await prisma.user.update({ where: { id: req.params.id }, data: { banned: false } });
  await logAudit({ actorId: req.userId!, action: "user.unban", targetType: "User", targetId: req.params.id });
  return res.json({ user: { id: updated.id, banned: updated.banned } });
});

// --- Content moderation ---

adminRouter.delete("/posts/:id", async (req: AuthedRequest, res) => {
  const post = await prisma.post.findUnique({ where: { id: req.params.id } });
  if (!post) return res.status(404).json({ error: "Post not found" });

  await prisma.post.delete({ where: { id: post.id } });
  await logAudit({
    actorId: req.userId!,
    action: "post.remove",
    targetType: "Post",
    targetId: post.id,
    metadata: { authorId: post.authorId, contentPreview: post.content.slice(0, 100) },
  });

  return res.status(204).send();
});

// --- Reports queue ---

adminRouter.get("/reports", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : "OPEN";
  const reports = await prisma.report.findMany({
    where: { status: status as any },
    orderBy: { createdAt: "desc" },
    include: { reporter: { select: { username: true, displayName: true } } },
    take: 50,
  });
  return res.json({ reports });
});

const resolveSchema = z.object({ status: z.enum(["RESOLVED", "DISMISSED"]) });

adminRouter.post("/reports/:id/resolve", async (req: AuthedRequest, res) => {
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const report = await prisma.report.update({
    where: { id: req.params.id },
    data: { status: parsed.data.status, resolvedAt: new Date() },
  });
  await logAudit({
    actorId: req.userId!,
    action: `report.${parsed.data.status.toLowerCase()}`,
    targetType: "Report",
    targetId: report.id,
  });

  return res.json({ report });
});

// --- Audit log ---

adminRouter.get("/audit-log", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const entries = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { actor: { select: { username: true, displayName: true } } },
  });
  return res.json({ entries });
});
