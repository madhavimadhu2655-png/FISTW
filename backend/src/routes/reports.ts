import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const reportsRouter = Router();

const createReportSchema = z.object({
  targetType: z.enum(["POST", "USER", "MESSAGE"]),
  targetId: z.string(),
  reason: z.string().min(1).max(500),
});

reportsRouter.post("/", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const report = await prisma.report.create({
    data: {
      reporterId: req.userId!,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      reason: parsed.data.reason,
    },
  });

  return res.status(201).json({ report });
});
