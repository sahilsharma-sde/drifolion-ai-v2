/** One step of how an answer was produced (shown in the "How this was answered" panel). */
export interface TraceStep {
  name: "supervisor" | "retrieval" | "generation";
  ms: number;
  detail?: string;
}

/** A passage of the user's document that an answer was based on. */
export interface SourceRef {
  n: number; // the [n] marker used in the answer text
  name: string; // file name
  page?: number;
  hash: string; // document id
  snippet: string;
  score?: number;
  cited?: boolean; // the answer actually referenced this passage
}

export interface TokenUsage {
  input?: number;
  output?: number;
  total?: number;
}

export type Route = "coding" | "rag" | "general";
