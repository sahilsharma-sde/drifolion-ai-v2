import { ChatGroq } from "@langchain/groq";

const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

// "low" keeps the model's hidden reasoning short: much faster answers and far
// fewer tokens counted against Groq's free-tier per-minute limit.
const reasoningEffort = (process.env.GROQ_REASONING_EFFORT || "low") as
  | "low"
  | "medium"
  | "high";

export const MODEL_NAME = model;

/** Writes answers. maxRetries lets the SDK wait out short 429/5xx hiccups. */
export const llm = new ChatGroq({
  model,
  temperature: 0.3,
  apiKey: process.env.GROQ_API_KEY,
  maxRetries: 3,
  maxTokens: Number(process.env.GROQ_MAX_TOKENS) || 2048,
  reasoningEffort,
});

/** Picks a route; its output is a few words, so it gets a small budget. */
export const routerLlm = new ChatGroq({
  model,
  temperature: 0,
  apiKey: process.env.GROQ_API_KEY,
  maxRetries: 2,
  maxTokens: 400,
  reasoningEffort,
});
