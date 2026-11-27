import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../services/authApi";

const SLOW_AFTER_MS = 2500; // answered faster than this: say nothing
const RETRY_EVERY_MS = 3000;
const GIVE_UP_AFTER = 25; // ~75 seconds

/**
 * Free hosting puts the backend to sleep when idle, and the first request
 * after that can take up to a minute. Instead of a frozen screen, this pings
 * the server as soon as the page opens and explains the wait if it's slow.
 */
export default function ServerWakeBanner() {
  // "checking" (silent) | "waking" | "down" | "ready"
  const [state, setState] = useState("checking");

  useEffect(() => {
    let cancelled = false;
    let retryTimer;

    const slowTimer = setTimeout(() => {
      if (!cancelled) setState((s) => (s === "checking" ? "waking" : s));
    }, SLOW_AFTER_MS);

    const ping = async (attempt) => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/health`, { cache: "no-store" });

        if (response.ok) {
          if (!cancelled) setState("ready");
          return;
        }
      } catch {
        // asleep or unreachable: try again below
      }

      if (cancelled) return;

      if (attempt >= GIVE_UP_AFTER) {
        setState("down");
        return;
      }

      retryTimer = setTimeout(() => ping(attempt + 1), RETRY_EVERY_MS);
    };

    ping(0);

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      clearTimeout(retryTimer);
    };
  }, []);

  if (state === "checking" || state === "ready") return null;

  return (
    <div className={`wake-banner ${state}`} role="status">
      {state === "waking" ? (
        <>
          <span className="wake-spinner" aria-hidden="true" />
          <span>
            <strong>Waking up the server…</strong> Free hosting sleeps when idle, so the
            first request can take up to a minute.
          </span>
        </>
      ) : (
        <span>
          The server isn't responding right now. Please try again in a few minutes.
        </span>
      )}
    </div>
  );
}
