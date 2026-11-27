import { SystemMessage } from "@langchain/core/messages";
import { llm } from "../config/groq";
import { ANSWER_STYLE } from "./style";
import type { TokenUsage } from "../types/trace";

export interface AgentResult {
  text: string;
  usage?: TokenUsage;
}

export const asText = (content: unknown) =>
  typeof content === "string" ? content : JSON.stringify(content);

export const toUsage = (meta: any): TokenUsage | undefined =>
  meta
    ? { input: meta.input_tokens, output: meta.output_tokens, total: meta.total_tokens }
    : undefined;

export async function codingAgent(messages: any[]): Promise<AgentResult> {
  const response = await llm.invoke([
    new SystemMessage(`
You are Drifolion Coding Agent, an expert in JavaScript, TypeScript, React, Node.js, Express, MongoDB and general software engineering.
For code requests, give the code first in a fenced block, then at most a few lines of explanation unless more is asked for.
For a quick question about syntax or a concept, answer in a sentence or two, with a tiny snippet only if it helps.
${ANSWER_STYLE}`),
    ...messages,
  ]);

  return { text: asText(response.content), usage: toUsage(response.usage_metadata) };
}
