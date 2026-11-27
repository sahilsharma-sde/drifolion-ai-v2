import { useState } from "react";
import { streamChat } from "../services/api";
import { getMessages } from "../services/conversationApi";

export default function useChat() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [streamingMessageIndex, setStreamingMessageIndex] = useState(null);

  // Updates the assistant message that is currently being written (the last one).
  const patchLast = (patch) =>
    setMessages((prev) =>
      prev.map((msg, index) =>
        index === prev.length - 1 ? { ...msg, ...patch(msg) } : msg,
      ),
    );

  const sendMessage = async (conversationId, query) => {
    if (!conversationId) {
      // Shouldn't happen (Home.jsx creates a conversation first), but never
      // leave the UI on a stuck spinner.
      console.error("sendMessage called without a conversationId");
      return;
    }

    setLoading(true);

    setMessages((prev) => {
      const updated = [
        ...prev,
        { role: "user", content: query },
        { role: "assistant", content: "", route: null },
      ];
      setStreamingMessageIndex(updated.length - 1);
      return updated;
    });

    let failure = null;

    try {
      await streamChat(conversationId, query, {
        onToken: (chunk) => patchLast((msg) => ({ content: msg.content + chunk })),

        // Fired as soon as the supervisor picks an agent, so the badge shows
        // while the answer is still being written.
        onRoute: (route) => patchLast(() => ({ route })),

        // Sources and the "how this was answered" trace arrive with the end of the answer.
        onMeta: (meta) =>
          patchLast(() => ({ sources: meta.sources, trace: meta.trace })),

        onError: (error) => {
          failure = error;
        },

        onDone: async () => {
          try {
            // Reload the saved messages (they include route, sources, trace).
            const fresh = await getMessages(conversationId);

            // A failed answer isn't saved, so show it inline instead of
            // letting the reload silently erase it.
            setMessages(
              failure
                ? [...fresh, { role: "assistant", content: "", error: failure.message }]
                : fresh,
            );
          } catch (error) {
            console.error(error);
            // Offline or server asleep: keep what's on screen and show why.
            if (failure) patchLast(() => ({ error: failure.message }));
          }

          setLoading(false);
          setStreamingMessageIndex(null);
        },
      });

      return null;
    } catch (error) {
      // streamChat already reset the loading state; hand the reason back so
      // the page can explain it (e.g. guest limit reached).
      return error;
    }
  };

  const loadMessages = async (conversationId) => {
    try {
      setMessages(await getMessages(conversationId));
    } catch (error) {
      console.error(error);
    }
  };

  return { messages, loading, sendMessage, loadMessages, streamingMessageIndex };
}
