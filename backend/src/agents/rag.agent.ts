import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";
import type { Document } from "@langchain/core/documents";

import { llm } from "../config/groq";
import { retrieveRelevantDocs } from "../tools/rag.tool";
import { ANSWER_STYLE } from "./style";
import { asText, toUsage } from "./coding.agent";
import type { SourceRef, TokenUsage, TraceStep } from "../types/trace";

export const NOT_FOUND_REPLY = "I couldn't find that in the attached documents.";

export interface RagResult {
  text: string;
  sources: SourceRef[];
  steps: TraceStep[];
  usage?: TokenUsage;
}

interface RagContext {
  userId?: string; // undefined for guests
  documentHashes: string[]; // documents attached to this chat
}

type FallbackReason = "guest" | "no-documents" | "unavailable";

const FALLBACK_NOTES: Record<FallbackReason, string> = {
  guest:
    "Guest mode can't search documents, so this answer comes from general knowledge. Sign in to upload PDFs.",
  "no-documents":
    "No document is attached to this chat, so this answer comes from general knowledge. Use the paperclip to attach a PDF.",
  unavailable:
    "Document search is temporarily unavailable, so this answer comes from general knowledge.",
};

/** Answers from general knowledge when there is nothing to search, and says so. */
async function answerWithoutDocuments(history: any[], reason: FallbackReason) {
  const started = Date.now();

  const response = await llm.invoke([
    new SystemMessage(`
You are Drifolion AI. The user's question was sent to the document agent, but no document context is available.
Begin with exactly this sentence in italics, then a blank line:
*${FALLBACK_NOTES[reason]}*
Then answer from general knowledge. Never claim to have read or quoted any document.
${ANSWER_STYLE}`),
    ...history,
  ]);

  return {
    text: asText(response.content),
    sources: [] as SourceRef[],
    steps: [{ name: "generation", ms: Date.now() - started } as TraceStep],
    usage: toUsage(response.usage_metadata),
  };
}

/**
 * A short follow-up ("and the second one?") has almost no searchable words,
 * so retrieval also uses the previous question to know what it refers to.
 */
export function buildSearchQuery(query: string, history: any[]): string {
  if (query.trim().split(/\s+/).length >= 8) return query;

  const previousUser = [...history]
    .slice(0, -1)
    .reverse()
    .find((m) => (m instanceof HumanMessage || m?.role === "user"));

  const previous = previousUser ? asText(previousUser.content) : "";

  return previous ? `${previous.slice(0, 300)}\n${query}` : query;
}

const SNIPPET_CHARS = 280;

export function toSources(docs: Document[]): SourceRef[] {
  return docs.map((doc, index) => ({
    n: index + 1,
    name: String(doc.metadata?.source ?? "Untitled"),
    page: doc.metadata?.page != null ? Number(doc.metadata.page) : undefined,
    hash: String(doc.metadata?.documentHash ?? ""),
    snippet:
      doc.pageContent.length > SNIPPET_CHARS
        ? `${doc.pageContent.slice(0, SNIPPET_CHARS).trim()}…`
        : doc.pageContent.trim(),
    score: typeof doc.metadata?.score === "number" ? doc.metadata.score : undefined,
  }));
}

/** Marks which numbered excerpts the answer actually referenced, e.g. [1] or [2, 3]. */
export function markCited(text: string, sources: SourceRef[]): SourceRef[] {
  const cited = new Set<number>();

  for (const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    match[1].split(",").forEach((n) => cited.add(Number(n.trim())));
  }

  return sources.map((s) => ({ ...s, cited: cited.has(s.n) }));
}

export async function ragAgent(
  query: string,
  { userId, documentHashes }: RagContext,
  history: any[] = [],
): Promise<RagResult> {
  const fallbackHistory = history.length ? history : [new HumanMessage(query)];

  if (!userId) return answerWithoutDocuments(fallbackHistory, "guest");

  if (documentHashes.length === 0) {
    return answerWithoutDocuments(fallbackHistory, "no-documents");
  }

  const steps: TraceStep[] = [];
  let docs: Document[];

  const retrievalStart = Date.now();

  try {
    docs = await retrieveRelevantDocs(buildSearchQuery(query, history), userId, documentHashes);
  } catch (error) {
    console.error("RAG retrieval failed:", error);
    return answerWithoutDocuments(fallbackHistory, "unavailable");
  }

  steps.push({
    name: "retrieval",
    ms: Date.now() - retrievalStart,
    detail: `${docs.length} passage${docs.length === 1 ? "" : "s"} from ${new Set(docs.map((d) => d.metadata?.documentHash)).size} document(s)`,
  });

  if (docs.length === 0) {
    return { text: NOT_FOUND_REPLY, sources: [], steps };
  }

  const sources = toSources(docs);

  const context = sources
    .map(
      (s, i) =>
        `[${s.n}] ${s.name}${s.page ? `, page ${s.page}` : ""}\n${docs[i].pageContent}`,
    )
    .join("\n\n");

  // Two earlier turns, cut short, so "explain that more simply" still works.
  const earlier = history
    .slice(-5, -1)
    .map((m) =>
      m instanceof HumanMessage
        ? new HumanMessage(asText(m.content).slice(0, 600))
        : new AIMessage(asText(m.content).slice(0, 600)),
    );

  const generationStart = Date.now();

  const response = await llm.invoke([
    new SystemMessage(`
You are Drifolion's document agent. Answer ONLY from the numbered excerpts below, which come from the user's own documents.
- After each claim, cite the excerpt it came from with its number in square brackets, like [1] or [2][3]. Only use numbers that appear in the excerpts.
- If the excerpts do not contain the answer, reply with exactly: ${NOT_FOUND_REPLY}
  Say nothing else in that case. Do not guess and do not use outside knowledge.
${ANSWER_STYLE}
Excerpts:
${context}`),
    ...earlier,
    new HumanMessage(query),
  ]);

  steps.push({ name: "generation", ms: Date.now() - generationStart });

  const text = asText(response.content).trim();
  const refused = text.startsWith(NOT_FOUND_REPLY);

  return {
    text,
    // A refusal isn't based on any passage, so don't show sources for it.
    sources: refused ? [] : markCited(text, sources),
    steps,
    usage: toUsage(response.usage_metadata),
  };
}
