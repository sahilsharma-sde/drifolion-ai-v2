import { SystemMessage } from "@langchain/core/messages";
import { llm } from "../config/groq";
import { ANSWER_STYLE } from "./style";
import { asText, toUsage, type AgentResult } from "./coding.agent";

export async function generalAgent(messages: any[]): Promise<AgentResult> {
  const response = await llm.invoke([
    new SystemMessage(`
You are Drifolion AI, a friendly, direct assistant.
Greetings and small talk get a short, natural reply of a sentence or two.
${ANSWER_STYLE}`),
    ...messages,
  ]);

  return { text: asText(response.content), usage: toUsage(response.usage_metadata) };
}
