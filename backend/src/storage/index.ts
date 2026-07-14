import fs from "fs";
import path from "path";
import crypto from "crypto";

export interface StoredFile {
  url: string;
  key: string;
}

const UPLOAD_DIR = path.join(__dirname, "..", "uploads");
const PUBLIC_BASE = process.env.PUBLIC_UPLOAD_URL || `http://localhost:${process.env.PORT || 4000}/uploads`;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function safeExt(mimetype: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/webm": "webm",
  };
  return map[mimetype] || "bin";
}

/**
 * Storage is behind this interface so swapping to S3 in production is a
 * one-file change (see saveToS3 below) — routes never touch the filesystem
 * or AWS SDK directly.
 */
export async function saveFile(buffer: Buffer, mimetype: string): Promise<StoredFile> {
  const driver = process.env.STORAGE_DRIVER || "local";
  if (driver === "s3") {
    return saveToS3(buffer, mimetype);
  }
  return saveToLocalDisk(buffer, mimetype);
}

function saveToLocalDisk(buffer: Buffer, mimetype: string): StoredFile {
  const key = `${crypto.randomUUID()}.${safeExt(mimetype)}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, key), buffer);
  return { url: `${PUBLIC_BASE}/${key}`, key };
}

// S3-compatible upload (AWS S3, Cloudflare R2, etc). Requires AWS SDK v3
// and these env vars: S3_BUCKET, S3_REGION, S3_PUBLIC_URL, and standard
// AWS credential resolution (env vars, instance role, etc).
async function saveToS3(buffer: Buffer, mimetype: string): Promise<StoredFile> {
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const bucket = process.env.S3_BUCKET;
  const region = process.env.S3_REGION;
  const publicUrl = process.env.S3_PUBLIC_URL; // e.g. CloudFront domain
  if (!bucket || !region || !publicUrl) {
    throw new Error("S3 storage misconfigured: set S3_BUCKET, S3_REGION, S3_PUBLIC_URL");
  }

  const client = new S3Client({ region });
  const key = `media/${crypto.randomUUID()}.${safeExt(mimetype)}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: mimetype,
    })
  );

  return { url: `${publicUrl}/${key}`, key };
}

export { UPLOAD_DIR };
