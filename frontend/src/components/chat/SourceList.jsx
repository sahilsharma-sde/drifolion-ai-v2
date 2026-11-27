import { useEffect, useRef } from "react";

/**
 * The passages of the user's documents an answer was based on. Passages the
 * answer cites are listed first-class; if the model cited none, everything
 * that was retrieved is shown and labelled as such.
 */
export default function SourceList({ sources, open, onToggle, highlight }) {
  const highlighted = useRef(null);

  useEffect(() => {
    if (open && highlight) {
      highlighted.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [open, highlight]);

  if (!sources?.length) return null;

  const cited = sources.filter((s) => s.cited);
  const shown = cited.length ? cited : sources;
  const label = cited.length
    ? `Sources (${cited.length})`
    : `Retrieved passages (${sources.length})`;

  return (
    <div className="trust-block">
      <button
        type="button"
        className="trust-toggle"
        onClick={onToggle}
        aria-expanded={open}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 3h9l4 4v14H6V3z M14 3v5h5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
        {label}
        <span className={`trust-chevron ${open ? "open" : ""}`}>▾</span>
      </button>

      {open && (
        <ol className="source-list">
          {shown.map((source) => (
            <li
              key={source.n}
              ref={highlight === source.n ? highlighted : null}
              className={`source-card ${highlight === source.n ? "highlight" : ""}`}
            >
              <div className="source-head">
                <span className="source-n">{source.n}</span>
                <span className="source-name" title={source.name}>
                  {source.name}
                </span>
                {source.page ? <span className="source-page">p. {source.page}</span> : null}
              </div>
              <p className="source-snippet">{source.snippet}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
