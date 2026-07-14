import { AIProvider } from "./provider";
import { HeuristicAIProvider } from "./heuristic";
import { OpenAIProvider } from "./openai";

let provider: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (provider) return provider;

  const apiKey = process.env.OPENAI_API_KEY;
  provider = apiKey ? new OpenAIProvider(apiKey) : new HeuristicAIProvider();

  if (!apiKey) {
    console.log("[ai] No OPENAI_API_KEY set — using built-in heuristic AI provider.");
  } else {
    console.log("[ai] OPENAI_API_KEY detected — using OpenAI provider.");
  }

  return provider;
}
