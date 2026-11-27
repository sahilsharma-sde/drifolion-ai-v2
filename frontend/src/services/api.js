import { API_BASE_URL, authFetch } from "./authApi";

// Token text is JSON-encoded by the server so newlines survive the stream.
// Older servers sent raw text, so fall back to it if it isn't valid JSON.
const decodeToken = (payload) => {
  try {
    const value = JSON.parse(payload);
    return typeof value === "string" ? value : payload;
  } catch {
    return payload;
  }
};

const decodeJson = (payload) => {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
};

/**
 * Streams one answer. Callbacks (all optional except onToken):
 *   onToken(text)   a piece of the answer
 *   onRoute(route)  which agent was chosen ("coding" | "rag" | "general")
 *   onMeta(meta)    { route, sources, trace } once the answer is complete
 *   onError(error)  { code, message } if generation failed
 *   onDone()        the stream ended (always called once)
 * Rejects (after onDone) when the request itself fails, e.g. guest limit.
 */
export const streamChat = async (
  conversationId,
  query,
  { onToken, onRoute, onMeta, onError, onDone } = {},
) => {
  if (!conversationId) {
    onError?.({ code: "NO_CHAT", message: "No active conversation. Please start a new chat." });
    onDone?.();
    return;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    onDone?.();
  };

  try {
    const response = await authFetch(`${API_BASE_URL}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ conversationId, message: query }),
    });

    if (!response.ok) {
      // Surface the server's own explanation (e.g. guest limit reached)
      const body = await response.json().catch(() => ({}));
      const error = new Error(body.message || `Request failed: ${response.status}`);
      error.code = body.code;
      throw error;
    }

    if (!response.body) {
      throw new Error("Response body is null");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line; each frame is an
      // "event: <name>" line followed by a "data: <payload>" line.
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";

      for (const frame of frames) {
        const lines = frame.split("\n");
        const eventLine = lines.find((l) => l.startsWith("event:"));
        const dataLine = lines.find((l) => l.startsWith("data:"));

        if (!dataLine) continue;

        const eventName = eventLine ? eventLine.replace(/^event:\s?/, "").trim() : "token";
        const payload = dataLine.replace(/^data:\s?/, "");

        if (eventName === "route") {
          onRoute?.(decodeToken(payload).trim());
        } else if (eventName === "meta") {
          const meta = decodeJson(payload);
          if (meta) onMeta?.(meta);
        } else if (eventName === "error") {
          const error = decodeJson(payload);
          if (error) onError?.(error);
        } else if (eventName === "done") {
          finish();
          return;
        } else {
          onToken?.(decodeToken(payload));
        }
      }
    }

    finish();
  } catch (error) {
    console.error("Streaming error:", error);

    // Errors with a code (e.g. guest limit) are explained by the page itself.
    if (!error.code) {
      onError?.({
        code: "NETWORK",
        message:
          "Couldn't reach Drifolion AI. If the server was idle it may still be waking up, so try again in a moment.",
      });
    }

    finish();
    throw error;
  }
};
