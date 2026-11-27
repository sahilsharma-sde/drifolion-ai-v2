import { Response } from "express";
import {
  createConversation,
  getConversations,
  getMessages,
  countConversations,
  assertConversationOwnership,
  setConversationDocuments,
} from "../services/conversation.service";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { AuthenticatedRequest, ownerOf } from "../middleware/auth.middleware";

export const createConversationController = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const { title } = req.body;

    if (!title) {
      throw new ApiError(400, "Title is required");
    }

    const owner = ownerOf(req);

    // Guest mode is a single chat; more chats need an account.
    if (owner.guestId && (await countConversations(owner)) >= 1) {
      throw new ApiError(
        403,
        "Guest mode includes one chat. Create a free account to start more.",
        "GUEST_ONE_CHAT",
      );
    }

    const conversation = await createConversation(owner, title);

    res.status(201).json({
      success: true,
      conversation,
    });
  },
);

export const getConversationsController = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const conversations = await getConversations(ownerOf(req));

    res.json({
      success: true,
      conversations,
    });
  },
);

export const getMessagesController = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const conversationId = req.params.id as string;

    await assertConversationOwnership(conversationId, ownerOf(req));

    const messages = await getMessages(conversationId);

    res.json({
      success: true,
      messages,
    });
  },
);

const HASH_PATTERN = /^[a-f0-9]{64}$/;
const MAX_ATTACHED_DOCUMENTS = 10;

/** Sets which of the user's documents this chat is allowed to answer from. */
export const setDocumentsController = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const owner = ownerOf(req);

    if (!owner.userId) {
      throw new ApiError(403, "Create a free account to use documents.");
    }

    const conversationId = req.params.id as string;
    await assertConversationOwnership(conversationId, owner);

    const hashes = req.body?.hashes;

    if (
      !Array.isArray(hashes) ||
      hashes.length > MAX_ATTACHED_DOCUMENTS ||
      !hashes.every((h) => typeof h === "string" && HASH_PATTERN.test(h))
    ) {
      throw new ApiError(
        400,
        `hashes must be a list of up to ${MAX_ATTACHED_DOCUMENTS} document ids`,
      );
    }

    // Retrieval is also filtered by userId, so an id that isn't the caller's
    // can never surface anyone else's text.
    const conversation = await setConversationDocuments(conversationId, [...new Set(hashes)]);

    res.json({ success: true, documentHashes: conversation?.documentHashes ?? [] });
  },
);
