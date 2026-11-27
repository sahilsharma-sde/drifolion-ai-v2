const MAX_MESSAGES = Number(process.env.HISTORY_MAX_MESSAGES) || 8;
const MAX_CHARS = Number(process.env.HISTORY_MAX_CHARS) || 1500;

/**
 * Keeps the prompt small: only the latest turns, and long earlier messages
 * (typically previous answers) are cut. A big history is the main thing that
 * pushes a free-tier request over the provider's tokens-per-minute limit.
 * The newest message is never trimmed.
 */
export function trimHistory<T extends { role: string; content: string }>(messages: T[]): T[] {
  const recent = messages.slice(-MAX_MESSAGES);

  return recent.map((message, index) => {
    const isLatest = index === recent.length - 1;

    if (isLatest || message.content.length <= MAX_CHARS) return message;

    return { ...message, content: `${message.content.slice(0, MAX_CHARS)}…` };
  });
}
