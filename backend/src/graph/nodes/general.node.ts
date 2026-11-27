import { AIMessage } from "@langchain/core/messages";
import { graphState } from "../state";
import { generalAgent } from "../../agents/general.agent";

export async function generalNode(state: typeof graphState.State) {
  const started = Date.now();
  const { text, usage } = await generalAgent(state.messages);

  return {
    messages: [new AIMessage(text)],
    steps: [{ name: "generation" as const, ms: Date.now() - started }],
    usage,
  };
}
