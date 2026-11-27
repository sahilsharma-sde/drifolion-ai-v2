/* Repository Layer */

import { Conversation } from "../models/conversation.model";
import { Message } from "../models/message.model";
import { Owner, ownerFilter } from "../types/owner";

export class ConversationRepository {
  async createConversation(owner: Owner, title: string) {
    return Conversation.create({ ...ownerFilter(owner), title });
  }

  async saveMessage(
    conversationId: string,
    role: "user" | "assistant",
    content: string,
    route?: "coding" | "rag" | "general",
    extras: { sources?: unknown[]; trace?: unknown } = {},
  ) {
    return Message.create({
      conversationId,
      role,
      content,
      ...(route ? { route } : {}),
      ...(extras.sources?.length ? { sources: extras.sources } : {}),
      ...(extras.trace ? { trace: extras.trace } : {}),
    });
  }

  async getMessages(conversationId: string) {
    return Message.find({ conversationId }).sort({ createdAt: 1 });
  }

  async getRecentMessages(conversationId: string, limit = 10) {
    // Newest `limit` messages, returned oldest-first. A second .sort() on the
    // same Mongoose query REPLACES the first (it doesn't re-sort the result),
    // so the old "sort -1, limit, sort 1" chain returned the OLDEST messages
    // and the model kept answering questions from earlier in the chat.
    const newest = await Message.find({ conversationId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit);

    return newest.reverse();
  }

  async updateSummary(conversationId: string, summary: string) {
    return Conversation.findByIdAndUpdate(
      conversationId,
      {
        summary,
      },
      {
        returnDocument: "after",
      },
    );
  }

  async updateTitle(conversationId: string, title: string) {
    return Conversation.findByIdAndUpdate(
      conversationId,
      { title },
      { returnDocument: "after" },
    );
  }

  // When an owner is given the lookup is scoped to them, so nobody can
  // fetch someone else's conversation.
  async getConversation(conversationId: string, owner?: Owner) {
    const query: Record<string, unknown> = { _id: conversationId };
    if (owner) Object.assign(query, ownerFilter(owner));

    return Conversation.findOne(query);
  }

  async getConversations(owner: Owner) {
    return Conversation.find(ownerFilter(owner)).sort({ updatedAt: -1 });
  }

  async countConversations(owner: Owner) {
    return Conversation.countDocuments(ownerFilter(owner));
  }

  /** Replaces the set of documents this chat may answer from. */
  async setDocuments(conversationId: string, hashes: string[]) {
    return Conversation.findByIdAndUpdate(
      conversationId,
      { documentHashes: hashes },
      { returnDocument: "after" },
    );
  }

  async addDocument(conversationId: string, hash: string) {
    return Conversation.findByIdAndUpdate(
      conversationId,
      { $addToSet: { documentHashes: hash } },
      { returnDocument: "after" },
    );
  }

  /** A deleted document must disappear from every chat that used it. */
  async removeDocumentEverywhere(userId: string, hash: string) {
    return Conversation.updateMany(
      { userId },
      { $pull: { documentHashes: hash } },
    );
  }
}
