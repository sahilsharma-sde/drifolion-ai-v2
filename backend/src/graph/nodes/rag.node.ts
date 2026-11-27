import { AIMessage } from "@langchain/core/messages";
import type { RunnableConfig } from "@langchain/core/runnables";

import { graphState } from "../state";
import { ragAgent } from "../../agents/rag.agent";

export async function ragNode(
  state: typeof graphState.State,
  config?: RunnableConfig,
) {
  const userMessage = state.messages[state.messages.length - 1].content as string;

  // Supplied per request through the graph's `configurable` options (see
  // chat.service.ts): who is asking, and which documents this chat may use.
  const userId = config?.configurable?.userId as string | undefined;
  const documentHashes = (config?.configurable?.documentHashes as string[] | undefined) ?? [];

  const { text, sources, steps, usage } = await ragAgent(
    userMessage,
    { userId, documentHashes },
    state.messages,
  );

  return {
    messages: [new AIMessage(text)],
    sources,
    steps,
    usage,
  };
}
