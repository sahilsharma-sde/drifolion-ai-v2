import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

function Spinner() {
  return (
    <div className="flex items-center justify-center h-screen bg-[var(--nexus-bg)]">
      <div className="h-8 w-8 rounded-full border-2 border-[var(--nexus-violet)] border-t-transparent animate-spin" />
    </div>
  );
}

/**
 * Lets in a logged-in user, or an anonymous guest (one per visitor).
 * If the guest chat can't start, stay on "/" and offer retry / log in
 * instead of redirecting away.
 */
export default function ProtectedRoute({ children }) {
  const { user, guest, loading, guestStatus, guestError, startGuest } = useAuth();

  const needsGuestSession = !loading && !user && !guest && guestStatus === "idle";

  useEffect(() => {
    if (needsGuestSession) startGuest();
  }, [needsGuestSession, startGuest]);

  if (loading || needsGuestSession || guestStatus === "claiming") {
    return <Spinner />;
  }

  if (user || guest) {
    return children;
  }

  return (
    <div className="flex h-screen items-center justify-center bg-[var(--nexus-bg)] px-6">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
          Couldn't start your guest chat
        </h1>
        <p className="mt-2 text-sm text-[var(--nexus-text-muted)]">
          {guestError || "The server may be waking up. Please try again."}
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={startGuest}
            className="rounded-xl bg-[image:var(--nexus-gradient)] px-4 py-2.5 text-sm font-medium text-white"
          >
            Try again
          </button>
          <Link
            to="/login"
            className="rounded-xl border border-[var(--nexus-border)] px-4 py-2.5 text-sm text-[var(--nexus-text)]"
          >
            Log in
          </Link>
          <Link
            to="/register"
            className="text-sm text-[var(--nexus-cyan)] hover:underline"
          >
            Create a free account
          </Link>
        </div>
      </div>
    </div>
  );
}
