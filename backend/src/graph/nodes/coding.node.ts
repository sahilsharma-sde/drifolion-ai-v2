import { AIMessage } from "@langchain/core/messages";
import { graphState } from "../state";
import { codingAgent } from "../../agents/coding.agent";

export async function codingNode(state: typeof graphState.State) {
  const started = Date.now();
  const { text, usage } = await codingAgent(state.messages);

  return {
    messages: [new AIMessage(text)],
    steps: [{ name: "generation" as const, ms: Date.now() - started }],
    usage,
  };
}
