import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const searchRouter = Router();

// Simple ILIKE search for this phase — fine at small-to-medium scale.
// Swap for Postgres `tsvector` full-text search or OpenSearch once query
// volume or relevance requirements grow (see README roadmap).
searchRouter.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) return res.json({ users: [], posts: [] });

  const [users, posts] = await Promise.all([
    prisma.user.findMany({
      where: {
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { displayName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, username: true, displayName: true, avatarUrl: true, bio: true },
      take: 10,
    }),
    prisma.post.findMany({
      where: { content: { contains: q, mode: "insensitive" } },
      orderBy: { createdAt: "desc" },
      include: { author: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
      take: 20,
    }),
  ]);

  return res.json({ users, posts });
});
