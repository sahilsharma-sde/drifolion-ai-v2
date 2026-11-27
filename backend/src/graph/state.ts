import { Annotation } from "@langchain/langgraph";
import type { SourceRef, TokenUsage, TraceStep } from "../types/trace";

export const graphState = Annotation.Root({
  messages: Annotation<any[]>({
    reducer: (state, update) => state.concat(update),
    default: () => [],
  }),

  route: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),

  // The supervisor's own one-line reason for the route (shown in the trace).
  routeReason: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),

  // Timings of each step, appended by whichever node ran.
  steps: Annotation<TraceStep[]>({
    reducer: (state, update) => state.concat(update),
    default: () => [],
  }),

  // Passages the Knowledge Agent based its answer on.
  sources: Annotation<SourceRef[]>({
    reducer: (_, update) => update,
    default: () => [],
  }),

  usage: Annotation<TokenUsage | undefined>({
    reducer: (_, update) => update,
    default: () => undefined,
  }),
});
