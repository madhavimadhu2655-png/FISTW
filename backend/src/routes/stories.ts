import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const storiesRouter = Router();

const createStorySchema = z.object({
  mediaUrl: z.string().url(),
  caption: z.string().max(200).default(""),
});

storiesRouter.post("/", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createStorySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const story = await prisma.story.create({
    data: {
      authorId: req.userId!,
      mediaUrl: parsed.data.mediaUrl,
      caption: parsed.data.caption,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    include: { author: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  });

  return res.status(201).json({ story });
});

// Active stories, grouped by author, newest author-activity first
storiesRouter.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const stories = await prisma.story.findMany({
    where: { expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    include: {
      author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      views: { where: { viewerId: req.userId }, select: { id: true } },
    },
  });

  const grouped = new Map<string, { author: any; items: any[]; hasUnseen: boolean }>();
  for (const s of stories) {
    const seen = s.views.length > 0;
    const entry = grouped.get(s.authorId) ?? { author: s.author, items: [], hasUnseen: false };
    entry.items.push({ id: s.id, mediaUrl: s.mediaUrl, caption: s.caption, createdAt: s.createdAt, seen });
    if (!seen) entry.hasUnseen = true;
    grouped.set(s.authorId, entry);
  }

  return res.json({ authors: Array.from(grouped.values()) });
});

storiesRouter.post("/:id/view", requireAuth, async (req: AuthedRequest, res) => {
  const story = await prisma.story.findUnique({ where: { id: req.params.id } });
  if (!story) return res.status(404).json({ error: "Story not found" });

  try {
    await prisma.storyView.create({ data: { storyId: story.id, viewerId: req.userId! } });
  } catch {
    // already viewed — idempotent
  }
  return res.status(204).send();
});
