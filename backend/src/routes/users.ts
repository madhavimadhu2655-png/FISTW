import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const usersRouter = Router();

usersRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    select: {
      id: true,
      username: true,
      email: true,
      displayName: true,
      bio: true,
      avatarUrl: true,
      isAdmin: true,
      createdAt: true,
      _count: { select: { posts: true } },
    },
  });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user });
});

usersRouter.get("/:username", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { username: req.params.username },
    select: {
      id: true,
      username: true,
      displayName: true,
      bio: true,
      avatarUrl: true,
      createdAt: true,
      _count: { select: { posts: true } },
    },
  });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user });
});
