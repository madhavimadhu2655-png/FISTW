import { AIProvider, ModerationResult, RankablePost } from "./provider";
import { HeuristicAIProvider } from "./heuristic";

const OPENAI_BASE = "https://api.openai.com/v1";

async function chatComplete(apiKey: string, system: string, user: string): Promise<string> {
  const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.7,
      max_tokens: 200,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI request failed: ${res.status}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

// Falls back to the heuristic provider on any API error so a transient
// OpenAI outage never blocks posting or chatting.
export class OpenAIProvider implements AIProvider {
  private fallback = new HeuristicAIProvider();

  constructor(private apiKey: string) {}

  async moderate(text: string): Promise<ModerationResult> {
    try {
      const res = await fetch(`${OPENAI_BASE}/moderations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ input: text }),
      });
      if (!res.ok) throw new Error(`Moderation request failed: ${res.status}`);
      const data = await res.json();
      const result = data.results?.[0];
      const categories = Object.entries(result?.categories ?? {})
        .filter(([, v]) => v)
        .map(([k]) => k);
      return { flagged: Boolean(result?.flagged), categories };
    } catch (err) {
      console.error("OpenAI moderation failed, falling back to heuristic:", err);
      return this.fallback.moderate(text);
    }
  }

  async suggestCaptions(draft: string): Promise<string[]> {
    try {
      const text = await chatComplete(
        this.apiKey,
        "You write short, punchy social media captions. Given a draft post, return exactly 3 alternative captions, one per line, no numbering, no extra commentary.",
        draft || "Write an engaging opening post for a new social app."
      );
      const lines = text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 3);
      return lines.length > 0 ? lines : this.fallback.suggestCaptions(draft);
    } catch (err) {
      console.error("OpenAI caption suggestion failed, falling back to heuristic:", err);
      return this.fallback.suggestCaptions(draft);
    }
  }

  async suggestReplies(lastMessage: string): Promise<string[]> {
    try {
      const text = await chatComplete(
        this.apiKey,
        "Given the last message in a chat, suggest exactly 3 short, natural reply options, one per line, no numbering.",
        lastMessage
      );
      const lines = text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 3);
      return lines.length > 0 ? lines : this.fallback.suggestReplies(lastMessage);
    } catch (err) {
      console.error("OpenAI reply suggestion failed, falling back to heuristic:", err);
      return this.fallback.suggestReplies(lastMessage);
    }
  }

  async rankFeed(viewerId: string, posts: RankablePost[]): Promise<string[]> {
    // Ranking the full feed via an LLM call per request doesn't scale or
    // stay cheap. Real implementations use embeddings + a vector DB.
    // Delegate to the same engagement/recency baseline for now — swap
    // this method out when that infra exists.
    return this.fallback.rankFeed(viewerId, posts);
  }
}
