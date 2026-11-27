import { getRouteMeta } from "../../constants/routes";

const STEP_LABELS = {
  supervisor: "Choose the agent",
  retrieval: "Search your documents",
  generation: "Write the answer",
};

const formatMs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

/**
 * "How this was answered": which agent the supervisor chose and why, what
 * each step took, the model, and token use. Everything shown here was
 * measured by the server for this answer; nothing is estimated.
 */
export default function TracePanel({ trace, open, onToggle }) {
  if (!trace?.steps?.length) return null;

  const route = getRouteMeta(trace.route);
  const longest = Math.max(...trace.steps.map((s) => s.ms), 1);
  const tokens = trace.usage?.total;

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
            d="M4 6h10M4 12h16M4 18h7"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        How this was answered
        <span className="trust-meta">{formatMs(trace.totalMs)}</span>
        <span className={`trust-chevron ${open ? "open" : ""}`}>▾</span>
      </button>

      {open && (
        <div className="trace-panel">
          {route && (
            <p className="trace-route">
              Routed to <strong>{route.label}</strong>
              {trace.reason ? <span>: {trace.reason}</span> : null}
            </p>
          )}

          <ul className="trace-steps">
            {trace.steps.map((step, i) => (
              <li key={`${step.name}-${i}`} className="trace-step">
                <div className="trace-step-head">
                  <span>{STEP_LABELS[step.name] || step.name}</span>
                  <span className="trace-ms">{formatMs(step.ms)}</span>
                </div>
                <div className="trace-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max((step.ms / longest) * 100, 3)}%` }} />
                </div>
                {step.detail && <div className="trace-detail">{step.detail}</div>}
              </li>
            ))}
          </ul>

          <p className="trace-foot">
            {trace.model && <span>{trace.model}</span>}
            {tokens ? (
              <span>
                {tokens.toLocaleString()} tokens
                {trace.usage.input != null && trace.usage.output != null
                  ? ` (${trace.usage.input.toLocaleString()} in, ${trace.usage.output.toLocaleString()} out)`
                  : ""}
              </span>
            ) : null}
            <span>{formatMs(trace.totalMs)} total</span>
          </p>
        </div>
      )}
    </div>
  );
}
