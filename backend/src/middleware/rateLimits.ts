import rateLimit from "express-rate-limit";

// General API traffic — generous, mainly a backstop against runaway clients.
export const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

// Login/register: the classic brute-force target. Keyed by IP, which is
// imperfect behind shared NATs/VPNs but a reasonable default; a production
// deployment behind a WAF (Cloudflare, AWS WAF) would layer in bot/IP
// reputation scoring on top of this, not replace it.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});

// Media upload: expensive (disk/bandwidth/S3 cost), so capped tighter than
// general reads.
export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many uploads. Please slow down." },
});

// AI endpoints: cheap for the heuristic provider, but real money per call
// once OPENAI_API_KEY is set — cap regardless so a runaway client can't
// rack up a bill.
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI requests. Please slow down." },
});
