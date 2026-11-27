export interface LlmErrorInfo {
  code: "RATE_LIMITED" | "TOO_LARGE" | "AI_AUTH" | "UPSTREAM" | "UNKNOWN";
  message: string;
}

/**
 * Turns a model-provider failure into something a user can act on. The full
 * error is always logged server-side; this is only what the browser sees.
 */
export function describeLlmError(error: any): LlmErrorInfo {
  const status: number | undefined =
    error?.status ?? error?.response?.status ?? error?.error?.status;
  const text = String(error?.message ?? "").toLowerCase();

  if (status === 429 || /rate limit|too many requests|tokens per minute/.test(text)) {
    const retryAfter = Number(
      error?.headers?.["retry-after"] ?? error?.response?.headers?.["retry-after"],
    );
    const wait = Number.isFinite(retryAfter) && retryAfter > 0
      ? `about ${Math.ceil(retryAfter)} seconds`
      : "a minute";

    return {
      code: "RATE_LIMITED",
      message: `The AI service is busy right now (free-tier rate limit). Please wait ${wait} and ask again.`,
    };
  }

  if (status === 413 || /request too large|context length|reduce your message|too many tokens/.test(text)) {
    return {
      code: "TOO_LARGE",
      message:
        "That request was too large for the model. Try a shorter question, or start a new chat.",
    };
  }

  if (status === 401 || status === 403) {
    return {
      code: "AI_AUTH",
      message: "The AI service rejected this server's API key. The site owner needs to check it.",
    };
  }

  if ((status && status >= 500) || /timeout|timed out|econnreset|fetch failed|network/.test(text)) {
    return {
      code: "UPSTREAM",
      message: "The AI service is temporarily unavailable. Please try again in a moment.",
    };
  }

  return {
    code: "UNKNOWN",
    message: "Something went wrong while generating the answer. Please try again.",
  };
}
