import { AIProvider, ModerationResult, RankablePost } from "./provider";

// Small, illustrative list — a real deployment would use a maintained
// classifier/wordlist service, not a hardcoded array. This exists so
// moderation is a real, working gate rather than a no-op stub.
const FLAGGED_TERMS = ["kill yourself", "slur_placeholder"];

export class HeuristicAIProvider implements AIProvider {
  async moderate(text: string): Promise<ModerationResult> {
    const lower = text.toLowerCase();
    const hit = FLAGGED_TERMS.find((term) => lower.includes(term));
    if (hit) {
      return { flagged: true, reason: "Content matched a restricted term", categories: ["harassment"] };
    }
    // Cheap heuristic: ALL CAPS shouting as a mild quality signal (not a block).
    const shoutRatio = (text.match(/[A-Z]/g)?.length ?? 0) / Math.max(text.length, 1);
    if (text.length > 20 && shoutRatio > 0.7) {
      return { flagged: false, reason: "Excessive shouting detected", categories: ["low_quality"] };
    }
    return { flagged: false, categories: [] };
  }

  async suggestCaptions(draft: string): Promise<string[]> {
    const base = draft.trim();
    if (!base) {
      return ["Share what's on your mind…", "New post incoming ✨", "Just had to share this."];
    }
    // Template-based rewrites — a real LLM provider replaces this 1:1.
    return [base, `${base} 🔥`, `${base.charAt(0).toUpperCase()}${base.slice(1).replace(/\.$/, "")} — thoughts?`].slice(
      0,
      3
    );
  }

  async suggestReplies(lastMessage: string): Promise<string[]> {
    const lower = lastMessage.toLowerCase();
    if (lower.includes("?")) {
      return ["Good question — let me think.", "Not sure yet, I'll check!", "Yes, definitely."];
    }
    if (/\b(thanks|thank you)\b/.test(lower)) {
      return ["You're welcome!", "Anytime!", "No problem at all."];
    }
    if (/\b(sad|sorry|upset)\b/.test(lower)) {
      return ["I'm sorry to hear that.", "That sounds tough — I'm here.", "Let me know if I can help."];
    }
    return ["Got it 👍", "Sounds good!", "Tell me more?"];
  }

  async rankFeed(_viewerId: string, posts: RankablePost[]): Promise<string[]> {
    const now = Date.now();
    const scored = posts.map((p) => {
      const ageHours = (now - p.createdAt.getTime()) / (1000 * 60 * 60);
      // Recency decay + engagement — a real recommender would add embeddings,
      // author-affinity, and click-through data. This is a working baseline.
      const recencyScore = Math.max(0, 48 - ageHours) / 48;
      const engagementScore = Math.log10(p.likeCount + 1);
      const score = recencyScore * 0.6 + engagementScore * 0.4;
      return { id: p.id, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.id);
  }
}
