import { Response } from "express";

import { streamChatGraph } from "../services/chat.service";
import { consumeGraphStream } from "../services/chatStream";
import { saveMessage, assertConversationOwnership } from "../services/conversation.service";
import { consumeGuestMessage } from "../services/guest.service";
import { AuthenticatedRequest, ownerOf } from "../middleware/auth.middleware";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { describeLlmError } from "../utils/llmError";
import { MODEL_NAME } from "../config/groq";

const MAX_MESSAGE_CHARS = 8000;

// Token text goes out JSON-encoded so newlines inside a token can't break
// the SSE framing (a raw "\n\n" inside `data:` would end the event early).
const send = (res: Response, event: string, data: unknown) =>
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

export const streamChat = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const { conversationId, message } = req.body;

    if (!conversationId || typeof message !== "string" || !message.trim()) {
      throw new ApiError(400, "conversationId and message are required");
    }

    if (message.length > MAX_MESSAGE_CHARS) {
      throw new ApiError(400, `Messages are limited to ${MAX_MESSAGE_CHARS} characters.`);
    }

    const owner = ownerOf(req);

    // Make sure this conversation belongs to the caller before we touch the
    // DB or spend tokens on a model call.
    await assertConversationOwnership(conversationId, owner);

    // Guests get a small free allowance. Checked before the stream opens so
    // an over-limit request gets a proper JSON error, not a broken SSE.
    if (owner.guestId) {
      await consumeGuestMessage(owner.guestId);
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // stop proxies buffering the stream
    res.flushHeaders();

    // If the browser goes away mid-answer, stop paying for tokens nobody reads.
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });

    const startedAt = Date.now();

    let text = "";
    let route: "coding" | "rag" | "general" | undefined;
    let routeReason: string | undefined;
    let sources: any[] = [];
    let steps: any[] = [];
    let usage: any;
    let failure: { code: string; message: string } | undefined;

    try {
      const stream = await streamChatGraph(conversationId, message, owner.userId, abort.signal);

      const result = await consumeGraphStream(stream, {
        onRoute: (r) => {
          route = r;
          send(res, "route", r);
        },
        onToken: (t) => send(res, "token", t),
      });

      ({ text, sources, steps, usage, routeReason } = result);
      route = result.route ?? route;
    } catch (error: any) {
      if (!abort.signal.aborted) {
        console.error("Stream error:", error);
        failure = describeLlmError(error);
      }
    }

    // Message.content is required, so an empty reply is never persisted.
    if (!text.trim() && !failure && !abort.signal.aborted) {
      failure = {
        code: "EMPTY",
        message: "No response was generated. Please try again.",
      };
    }

    const trace = {
      route,
      reason: routeReason,
      steps,
      totalMs: Date.now() - startedAt,
      model: MODEL_NAME,
      usage,
    };

    // An error with no answer saves nothing; a partial answer is kept.
    if (text.trim()) {
      try {
        await saveMessage(conversationId, "assistant", text, route, {
          sources,
          trace,
        });
      } catch (saveErr) {
        console.error("Failed to save assistant message:", saveErr);
      }
    }

    if (!res.writableEnded && !abort.signal.aborted) {
      if (text.trim()) send(res, "meta", { route, sources, trace });
      if (failure) send(res, "error", failure);
      res.write(`event: done\ndata: "[DONE]"\n\n`);
      res.end();
    }
  },
);
