import { Router } from "express";
import { z } from "zod";
import { getAIProvider } from "../ai";
import { requireAuth } from "../middleware/auth";
import { aiLimiter } from "../middleware/rateLimits";

export const aiRouter = Router();
aiRouter.use(aiLimiter);

const captionSchema = z.object({ draft: z.string().max(2000).default("") });

aiRouter.post("/suggest-captions", requireAuth, async (req, res) => {
  const parsed = captionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const suggestions = await getAIProvider().suggestCaptions(parsed.data.draft);
  return res.json({ suggestions });
});

const replySchema = z.object({ lastMessage: z.string().min(1).max(2000) });

aiRouter.post("/suggest-replies", requireAuth, async (req, res) => {
  const parsed = replySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const suggestions = await getAIProvider().suggestReplies(parsed.data.lastMessage);
  return res.json({ suggestions });
});
