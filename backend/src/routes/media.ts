import { Router } from "express";
import multer from "multer";
import { saveFile } from "../storage";
import { AuthedRequest, requireAuth } from "../middleware/auth";
import { uploadLimiter } from "../middleware/rateLimits";

export const mediaRouter = Router();

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
]);
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25MB — generous for images, modest for short clips

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error("Unsupported file type"));
    }
    cb(null, true);
  },
});

mediaRouter.post("/upload", uploadLimiter, requireAuth, (req: AuthedRequest, res) => {
  upload.single("file")(req, res, async (err) => {
    if (err) {
      const message = err.message === "Unsupported file type" ? err.message : "Upload failed — file may be too large (max 25MB)";
      return res.status(400).json({ error: message });
    }
    if (!req.file) {
      return res.status(400).json({ error: "No file provided" });
    }

    try {
      const stored = await saveFile(req.file.buffer, req.file.mimetype);
      return res.status(201).json({ url: stored.url, mimetype: req.file.mimetype });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: "Storage error" });
    }
  });
});
