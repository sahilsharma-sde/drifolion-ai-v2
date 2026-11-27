import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "../../styles/messageBubble.css";
import CodeBlock from "./CodeBlock";
import "../../styles/chat.css";
import "../../styles/trust.css";
import SourceList from "./SourceList";
import TracePanel from "./TracePanel";
import { formatTime } from "../../services/conversationApi";
import { LogoMark } from "../branding/Logo";
import { getRouteMeta } from "../../constants/routes";
import { useAuth } from "../../context/AuthContext";

function UserAvatar() {
  const { user } = useAuth();

  const initials = user?.name
    ?.split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="message-avatar user-avatar-mark">
      {user?.avatar ? (
        <img src={user.avatar} alt={user.name} />
      ) : (
        <span>{initials || "U"}</span>
      )}
    </div>
  );
}

// Turns [1], [2][3] and [2, 3] in a document answer into links the custom
// renderer below shows as small clickable chips. Only numbers that match a
// real source are linked, so stray brackets are left alone.
function linkCitations(text, sources) {
  if (!sources?.length) return text;

  const valid = new Set(sources.map((s) => s.n));

  return text
    .replace(/\[(\d+(?:\s*,\s*\d+)+)\]/g, (_, list) =>
      list.split(",").map((n) => `[${n.trim()}]`).join(""),
    )
    .replace(/\[(\d+)\](?!\()/g, (match, n) =>
      valid.has(Number(n)) ? `[${n}](#cite-${n})` : match,
    );
}

export default function MessageBubble({ message, isStreaming }) {
  const isUser = message.role === "user";
  const routeMeta = !isUser ? getRouteMeta(message.route) : null;

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [highlight, setHighlight] = useState(null);

  const showCitations = !isUser && message.route === "rag" && message.sources?.length;
  const markdown = showCitations
    ? linkCitations(message.content, message.sources)
    : message.content;

  const openSource = (n) => {
    setHighlight(n);
    setSourcesOpen(true);
  };

  return (
    <div className={`message-row ${isUser ? "user-row" : "assistant-row"}`}>
      {!isUser && (
        <div className="message-avatar assistant-avatar-mark">
          <LogoMark size={20} />
        </div>
      )}

      <div className="message-col">
        {!isUser && routeMeta && (
          <div
            className="route-badge"
            style={{ "--route-color": routeMeta.color }}
          >
            <span className="route-badge-icon">{routeMeta.icon}</span>
            {routeMeta.label}
          </div>
        )}

        <div
          className={`message-bubble ${
            isUser ? "user-bubble" : "assistant-bubble"
          }`}
        >
          {isStreaming ? (
            <>
              <pre className="streaming-content">{message.content}</pre>
              <span className="streaming-cursor">▋</span>
            </>
          ) : (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a({ href, children }) {
                  const cite = /^#cite-(\d+)$/.exec(href || "");

                  if (cite) {
                    return (
                      <button
                        type="button"
                        className="cite-chip"
                        onClick={() => openSource(Number(cite[1]))}
                        title={`Show source ${cite[1]}`}
                      >
                        {cite[1]}
                      </button>
                    );
                  }

                  return (
                    <a href={href} target="_blank" rel="noreferrer">
                      {children}
                    </a>
                  );
                },
                code({ inline, className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || "");

                  if (!inline && match) {
                    return (
                      <CodeBlock
                        language={match[1]}
                        value={String(children).replace(/\n$/, "")}
                      />
                    );
                  }

                  return (
                    <code className={className} {...props}>
                      {children}
                    </code>
                  );
                },
              }}
            >
              {markdown}
            </ReactMarkdown>
          )}

          {message.error && (
            <div className="message-error" role="alert">
              <span aria-hidden="true">⚠</span> {message.error}
            </div>
          )}
        </div>

        {!isUser && !isStreaming && (
          <>
            <SourceList
              sources={showCitations ? message.sources : null}
              open={sourcesOpen}
              onToggle={() => {
                setHighlight(null);
                setSourcesOpen((o) => !o);
              }}
              highlight={highlight}
            />
            <TracePanel
              trace={message.trace}
              open={traceOpen}
              onToggle={() => setTraceOpen((o) => !o)}
            />
          </>
        )}

        {message.createdAt && (
          <div className={`message-time ${isUser ? "align-right" : ""}`}>
            {formatTime(message.createdAt)}
          </div>
        )}
      </div>

      {isUser && <UserAvatar />}
    </div>
  );
}
