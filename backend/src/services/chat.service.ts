import { SystemMessage } from "@langchain/core/messages";

import {
  getConversation,
  getRecentMessages,
  updateConversationTitle,
  saveMessage,
} from "./conversation.service";

import { drifolionGraph } from "../graph/drifolion.graph";
import { mapMessages } from "../utils/messageMapper";
import { trimHistory } from "../utils/history";

export async function streamChatGraph(
  conversationId: string,
  message: string,
  userId?: string, // undefined for guest sessions
  signal?: AbortSignal, // aborts the model call if the browser disconnects
) {
  await saveMessage(conversationId, "user", message);

  const conversation = await getConversation(conversationId);

  if (conversation && conversation.title === "New Chat") {
    const title = message.trim().split(/\s+/).slice(0, 5).join(" ");

    await updateConversationTitle(conversationId, title);
  }

  const recentMessages = await getRecentMessages(conversationId, 10);

  const messages = [];

  if (conversation?.summary) {
    messages.push(new SystemMessage(`Conversation Summary:\n\n${conversation.summary}`));
  }

  messages.push(
    ...mapMessages(
      trimHistory(recentMessages.map((m) => ({ role: m.role, content: m.content }))),
    ),
  );

  // Only documents attached to THIS chat may be searched, and only for
  // signed-in users (guests have no library).
  const documentHashes = userId ? (conversation?.documentHashes ?? []) : [];

  return drifolionGraph.stream(
    { messages },
    {
      streamMode: ["messages", "updates"],
      // Read by nodes via config.configurable
      configurable: { userId, documentHashes },
      signal,
    },
  );
}
