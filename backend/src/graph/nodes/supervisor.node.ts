import type { RunnableConfig } from "@langchain/core/runnables";
import { supervisorAgent } from "../../agents/supervisor.agent";
import type { graphState } from "../state";

export async function supervisorNode(
  state: typeof graphState.State,
  config?: RunnableConfig,
) {
  const started = Date.now();
  const userMessage = state.messages[state.messages.length - 1].content;

  const documentHashes = (config?.configurable?.documentHashes as string[] | undefined) ?? [];
  const hasDocuments = documentHashes.length > 0;

  let route: "coding" | "rag" | "general" = "general";
  let reason = "";

  try {
    const result = await supervisorAgent.invoke(`
You are Drifolion Supervisor. Pick exactly one route for the user's message.

coding: programming, debugging, software engineering, algorithms, frameworks, databases, system design.
general: greetings, casual chat, opinions, brainstorming, everyday questions, general knowledge, anything else.
${
  hasDocuments
    ? `rag: the user has attached documents to this chat. Choose rag for questions about their content: summaries, "in the document", "according to the file", facts, figures, names, policies, or topics the documents likely cover. If the question is clearly unrelated to any document (small talk, a coding task), do not choose rag.`
    : `There are NO documents attached to this chat, so never choose rag.`
}

User message:
${userMessage}
`);

    route = result.route;
    reason = result.reason ?? "";
  } catch (error) {
    // A failed routing call shouldn't kill the whole answer.
    console.error("Supervisor routing failed, defaulting to general:", error);
    reason = "Routing unavailable, used the general agent.";
  }

  // Safety net: the Knowledge Agent needs documents to search.
  if (route === "rag" && !hasDocuments) route = "general";

  console.log("🧠 Supervisor Route:", route, reason ? `(${reason})` : "");

  return {
    route,
    routeReason: reason,
    steps: [{ name: "supervisor" as const, ms: Date.now() - started, detail: reason || undefined }],
  };
}
