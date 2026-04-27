/**
 * App.jsx — CrickTap
 * Central router + page orchestrator.
 *
 * ROUTING DECISIONS:
 * - No React Router. Hash-based routing with a single useState.
 *   React Router adds ~25KB to the bundle and introduces loader
 *   complexity we don't need. 5 pages = 5 hash states = 30 lines.
 *
 * - URL patterns:
 *   /                     → HomePage
 *   /#/create             → CreateMatch (QuickSetup)
 *   /#/score/:matchId     → ScorePage  (scorer — needs edit token)
 *   /#/view/:matchId      → ViewPage   (spectator — public)
 *   /#/scorecard/:matchId → Scorecard  (end of match)
 *
 * - On mount, App reads window.location.hash and boots directly to
 *   the right page. This is the WhatsApp link flow:
 *   user taps cricktap.app/#/view/abc-7x3 → lands on ViewPage instantly.
 *
 * - Edit token is read from localStorage on mount. If a scorer returns
 *   to /#/score/:id and their token matches, they get scoring controls.
 *   If token is missing, they see the ViewPage instead.
 *
 * - No page transitions/animations — they add 200-400ms of perceived
 *   lag. Instant swap is faster and correct for a live scoring tool.
 *
 * PERFORMANCE:
 * - Each page is lazy-loaded with React.lazy + Suspense.
 *   ScorePage loads first (most used). Others load on demand.
 *   This keeps the initial bundle tiny for spectators on slow networks
 *   who only ever see ViewPage.
 * - matchStore is NOT imported here — pages subscribe directly.
 *   App.jsx re-renders only on route change, never on ball updates.
 */

import { useState, useEffect, lazy, Suspense, useCallback } from "react";

// ── Lazy page imports ─────────────────────────────────────────────────────────
// Vite splits each into its own chunk. Spectators only download ViewPage.
const HomePage   = lazy(() => import("./pages/HomePage"));
const CreateMatch = lazy(() => import("./pages/CreateMatch"));
const ScorePage  = lazy(() => import("./pages/ScorePage"));
const ViewPage   = lazy(() => import("./pages/ViewPage"));
const Scorecard  = lazy(() => import("./pages/Scorecard"));

// ── Route parsing ─────────────────────────────────────────────────────────────
// Reads window.location.hash and returns a route object.
// Called once on mount + on every hashchange event.
function parseHash() {
  const hash = window.location.hash.replace("#", "") || "/";
  const parts = hash.split("/").filter(Boolean);
  const page  = parts[0] || "home";
  const id    = parts[1] ?? null;

  if (!parts.length || page === "home") return { page: "home",      matchId: null };
  if (page === "create")               return { page: "create",     matchId: null };
  if (page === "score"  && id)         return { page: "score",      matchId: id };
  if (page === "view"   && id)         return { page: "view",       matchId: id };
  if (page === "scorecard" && id)      return { page: "scorecard",  matchId: id };

  return { page: "home", matchId: null };
}

// ── Navigation helpers ────────────────────────────────────────────────────────
// Push a new hash without triggering a full page reload.
function navigate(path) {
  window.location.hash = path;
}

// ── Edit token helpers ────────────────────────────────────────────────────────
// Tokens are stored as  editTokens: { [matchId]: token }
// so a user can have tokens for multiple matches.
const TOKEN_KEY = "ct_edit_tokens";

function getToken(matchId) {
  try {
    const map = JSON.parse(localStorage.getItem(TOKEN_KEY) || "{}");
    return map[matchId] ?? null;
  } catch {
    return null;
  }
}

function saveToken(matchId, token) {
  try {
    const map = JSON.parse(localStorage.getItem(TOKEN_KEY) || "{}");
    map[matchId] = token;
    localStorage.setItem(TOKEN_KEY, JSON.stringify(map));
  } catch {
    // localStorage unavailable — no persistent token, warn user
    console.warn("CrickTap: localStorage unavailable. Edit token not saved.");
  }
}

// ── Minimal loading screen ────────────────────────────────────────────────────
// Shown only while a page chunk is downloading (<100ms on Jio 4G for most).
// No spinner animation — avoids janky flash for fast connections.
function PageLoader() {
  return (
    <div style={{
      minHeight: "100dvh",
      background: "#0d0d0d",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}>
      <span style={{
        fontFamily: "'Barlow Condensed', sans-serif",
        fontSize: 24,
        fontWeight: 900,
        color: "#c8ff00",
        letterSpacing: 1,
      }}>
        CRICKTAP
      </span>
    </div>
  );
}

// ── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  const [route, setRoute] = useState(parseHash);

  // Listen for hash changes (back button, direct link, navigate() calls)
  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // ── Navigation actions — passed as props to pages ─────────────────────────
  // Each is a stable callback (no recreate on re-render) — pages are memo'd
  // so they only re-render if their own props change, not on every route swap.

  const goHome = useCallback(() => navigate("/"), []);

  const goCreate = useCallback(() => navigate("/create"), []);

  // Called by CreateMatch after POST /match succeeds
  // Saves token, navigates scorer to ScorePage
  const goScore = useCallback((matchId, editToken) => {
    saveToken(matchId, editToken);
    navigate(`/score/${matchId}`);
  }, []);

  // Called by ViewPage CTA, HomePage "START MATCH"
  const goView = useCallback((matchId) => {
    navigate(`/view/${matchId}`);
  }, []);

  // Called by ScorePage "End Match"
  const goScorecard = useCallback((matchId) => {
    navigate(`/scorecard/${matchId}`);
  }, []);

  // ── Token check for ScorePage ─────────────────────────────────────────────
  // If someone navigates to /#/score/:id without a token (e.g. copy-pasted
  // the URL), redirect them to ViewPage. They're a spectator, not a scorer.
  const { page, matchId } = route;

  if (page === "score" && matchId) {
    const token = getToken(matchId);
    if (!token) {
      // No token → spectator view. Don't render ScorePage at all.
      return (
        <Suspense fallback={<PageLoader />}>
          <ViewPage
            matchId={matchId}
            onStartMatch={goCreate}
          />
        </Suspense>
      );
    }
  }

  // ── Page render ───────────────────────────────────────────────────────────
  return (
    <Suspense fallback={<PageLoader />}>
      {page === "home" && (
        <HomePage
          onStartMatch={goCreate}
          onCustomize={goCreate}
          onViewMatch={goView}
        />
      )}

      {page === "create" && (
        <CreateMatch
          onBack={goHome}
          onStart={goScore}        // (matchId, editToken) → ScorePage
        />
      )}

      {page === "score" && matchId && (
        <ScorePage
          matchId={matchId}
          editToken={getToken(matchId)}
          onEndMatch={() => goScorecard(matchId)}
          onBack={goHome}
        />
      )}

      {page === "view" && matchId && (
        <ViewPage
          matchId={matchId}
          onStartMatch={goCreate}  // CTA — the growth loop
        />
      )}

      {page === "scorecard" && matchId && (
        <Scorecard
          matchId={matchId}
          onNewMatch={goCreate}
          onHome={goHome}
        />
      )}
    </Suspense>
  );
}