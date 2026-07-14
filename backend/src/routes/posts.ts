import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { createNotification } from "../lib/notifications";
import { getAIProvider } from "../ai";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const postsRouter = Router();

const createPostSchema = z.object({
  content: z.string().max(2000),
  mediaUrls: z.array(z.string().url()).max(10).default([]),
}).refine((data) => data.content.trim().length > 0 || data.mediaUrls.length > 0, {
  message: "Post must have text or media",
});

postsRouter.post("/", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createPostSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  if (parsed.data.content.trim()) {
    const moderation = await getAIProvider().moderate(parsed.data.content);
    if (moderation.flagged) {
      return res.status(422).json({
        error: "This post was blocked by content moderation.",
        reason: moderation.reason,
        categories: moderation.categories,
      });
    }
  }

  const post = await prisma.post.create({
    data: { content: parsed.data.content, mediaUrls: parsed.data.mediaUrls, authorId: req.userId! },
    include: { author: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  });

  return res.status(201).json({ post: { ...post, likeCount: 0, likedByMe: false } });
});

// Feed: cursor-based pagination, newest first. Optional ?author=username
// filters to a single user's posts (used by profile pages).
postsRouter.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
  const authorUsername = typeof req.query.author === "string" ? req.query.author : undefined;

  const authorFilter = authorUsername ? await prisma.user.findUnique({ where: { username: authorUsername } }) : null;
  if (authorUsername && !authorFilter) {
    return res.json({ posts: [], nextCursor: null });
  }

  const posts = await prisma.post.findMany({
    take: limit + 1,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    where: authorFilter ? { authorId: authorFilter.id } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      likes: { where: { userId: req.userId }, select: { id: true } },
      _count: { select: { likes: true } },
    },
  });

  const hasMore = posts.length > limit;
  const page = hasMore ? posts.slice(0, limit) : posts;

  return res.json({
    posts: page.map((p) => ({
      id: p.id,
      content: p.content,
      mediaUrls: p.mediaUrls,
      createdAt: p.createdAt,
      author: p.author,
      likeCount: p._count.likes,
      likedByMe: p.likes.length > 0,
    })),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  });
});

// AI-ranked feed: pulls a recent window of candidate posts, then lets the
// AI provider (heuristic engagement/recency baseline, or an LLM-backed
// ranker if configured) order them for this viewer.
postsRouter.get("/recommended", requireAuth, async (req: AuthedRequest, res) => {
  const candidates = await prisma.post.findMany({
    take: 100,
    orderBy: { createdAt: "desc" },
    include: {
      author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      likes: { where: { userId: req.userId }, select: { id: true } },
      _count: { select: { likes: true } },
    },
  });

  const rankedIds = await getAIProvider().rankFeed(
    req.userId!,
    candidates.map((p) => ({
      id: p.id,
      authorId: p.authorId,
      content: p.content,
      likeCount: p._count.likes,
      createdAt: p.createdAt,
      likedByMe: p.likes.length > 0,
    }))
  );

  const byId = new Map(candidates.map((p) => [p.id, p]));
  const ordered = rankedIds.map((id) => byId.get(id)).filter(Boolean).slice(0, 20) as typeof candidates;

  return res.json({
    posts: ordered.map((p) => ({
      id: p.id,
      content: p.content,
      mediaUrls: p.mediaUrls,
      createdAt: p.createdAt,
      author: p.author,
      likeCount: p._count.likes,
      likedByMe: p.likes.length > 0,
    })),
  });
});

postsRouter.post("/:id/like", requireAuth, async (req: AuthedRequest, res) => {
  const postId = req.params.id;
  const post = await prisma.post.findUnique({ where: { id: postId } });
  if (!post) return res.status(404).json({ error: "Post not found" });

  try {
    await prisma.like.create({ data: { postId, userId: req.userId! } });
    const actor = await prisma.user.findUnique({ where: { id: req.userId! }, select: { displayName: true } });
    await createNotification({
      recipientId: post.authorId,
      actorId: req.userId!,
      type: "LIKE",
      message: `${actor?.displayName ?? "Someone"} liked your post`,
      postId,
    });
  } catch {
    // already liked (unique constraint) — treat as idempotent
  }
  const likeCount = await prisma.like.count({ where: { postId } });
  return res.json({ likedByMe: true, likeCount });
});

postsRouter.delete("/:id/like", requireAuth, async (req: AuthedRequest, res) => {
  const postId = req.params.id;
  await prisma.like.deleteMany({ where: { postId, userId: req.userId! } });
  const likeCount = await prisma.like.count({ where: { postId } });
  return res.json({ likedByMe: false, likeCount });
});
