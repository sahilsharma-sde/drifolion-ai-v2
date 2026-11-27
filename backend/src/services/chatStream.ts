import type { Route, SourceRef, TokenUsage, TraceStep } from "../types/trace";

// Only these graph nodes write the answer the user sees. The supervisor also
// runs an LLM call (to pick a route); without this filter its raw output,
// e.g. {"route":"coding"}, would leak into the chat as if it were the reply.
const ANSWER_NODES = new Set<string>(["coding", "rag", "general"]);

export interface ChatResult {
  text: string;
  route?: Route;
  routeReason?: string;
  sources: SourceRef[];
  steps: TraceStep[];
  usage?: TokenUsage;
}

interface Handlers {
  onRoute(route: Route): void;
  onToken(text: string): void;
}

const contentOf = (message: any): string =>
  typeof message?.content === "string" ? message.content : "";

/**
 * Reads LangGraph's combined stream (modes "messages" + "updates") and turns
 * it into: live tokens for the answer, the chosen route, and the structured
 * results each node returned (sources, timings, token usage).
 */
export async function consumeGraphStream(
  stream: AsyncIterable<any>,
  { onRoute, onToken }: Handlers,
): Promise<ChatResult> {
  const result: ChatResult = { text: "", sources: [], steps: [] };

  for await (const item of stream) {
    const [mode, payload] = item;

    if (mode === "messages") {
      const [messageChunk, metadata] = payload;

      if (!ANSWER_NODES.has(metadata?.langgraph_node)) continue;

      // A complete AIMessage (not a chunk) repeats what the node's update
      // delivers below, so only real token chunks are streamed from here.
      if (messageChunk?.constructor?.name === "AIMessage") continue;

      const text = contentOf(messageChunk);

      if (text) {
        result.text += text;
        onToken(text);
      }
      continue;
    }

    if (mode === "updates") {
      for (const [node, update] of Object.entries<any>(payload ?? {})) {
        if (!update) continue;

        if (update.steps?.length) result.steps.push(...update.steps);

        if (node === "supervisor") {
          if (update.route) {
            result.route = update.route;
            result.routeReason = update.routeReason || undefined;
            onRoute(update.route);
          }
          continue;
        }

        if (!ANSWER_NODES.has(node)) continue;

        if (update.sources) result.sources = update.sources;
        if (update.usage) result.usage = update.usage;

        // A node that returns a ready-made message without streaming tokens
        // (e.g. a fixed "not found" reply) still has to reach the user.
        const finalText = contentOf(update.messages?.[update.messages.length - 1]);

        if (!result.text && finalText) {
          result.text = finalText;
          onToken(finalText);
        }
      }
    }
  }

  return result;
}
