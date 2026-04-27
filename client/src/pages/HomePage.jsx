/**
 * HomePage.jsx — CrickTap
 *
 * PERFORMANCE DECISIONS:
 * - No heavy libraries for the counter animation — pure requestAnimationFrame
 * - Live match cards are static skeletons until API resolves
 * - No image assets on this screen — zero network blocking
 * - Bottom nav uses pointer events, not click, for instant response
 * - Active matches count animates in after 400ms — doesn't block paint
 */

import { useEffect, useRef, useState, useCallback } from "react";

// ─── Shared design tokens (mirror ScorePage) ──────────────────────────────────
const STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,700;0,800;0,900;1,900&family=DM+Sans:wght@400;500;600&display=swap');

  :root {
    --bg:           #0d0d0d;
    --surface-1:    #141414;
    --surface-2:    #1c1c1c;
    --surface-3:    #282828;
    --border:       #2a2a2a;
    --accent:       #c8ff00;
    --text-primary: #f0f0f0;
    --text-muted:   #555;
    --font-display: 'Barlow Condensed', sans-serif;
    --font-body:    'DM Sans', sans-serif;
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--text-primary);
    font-family: var(--font-body);
    -webkit-font-smoothing: antialiased;
    overscroll-behavior: none;
  }
  button {
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
    user-select: none;
    outline: none;
    border: none;
    cursor: pointer;
  }

  @keyframes fadeUp {
    from { opacity: 0; transform: translateY(16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes livePulse {
    0%,100% { box-shadow: 0 0 0 2px #22c55e33; }
    50%     { box-shadow: 0 0 0 4px #22c55e22; }
  }
  @keyframes boltPulse {
    0%,100% { opacity: 1; }
    50%     { opacity: 0.6; }
  }
`;

// ─── useCountUp — animates a number from 0 to target ─────────────────────────
// Pure rAF, no dependencies. Starts after `delay` ms.
function useCountUp(target, delay = 400) {
  const [value, setValue] = useState(null);
  useEffect(() => {
    const timeout = setTimeout(() => {
      let start = null;
      const duration = 900;
      const step = (ts) => {
        if (!start) start = ts;
        const progress = Math.min((ts - start) / duration, 1);
        // Ease out
        const eased = 1 - Math.pow(1 - progress, 3);
        setValue(Math.round(eased * target));
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, delay);
    return () => clearTimeout(timeout);
  }, [target, delay]);

  if (value === null) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value);
}

// ─── LiveDot ──────────────────────────────────────────────────────────────────
const LiveDot = () => (
  <div style={{
    width: 6, height: 6, borderRadius: "50%",
    background: "#22c55e",
    animation: "livePulse 1.5s ease-in-out infinite",
    flexShrink: 0,
  }} />
);

// ─── MatchCard ────────────────────────────────────────────────────────────────
const MatchCard = ({ match }) => {
  const [pressed, setPressed] = useState(false);

  return (
    <div
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      style={{
        background: pressed ? "var(--surface-2)" : "var(--surface-1)",
        border: `1.5px solid ${match.live ? "#1a2a0a" : "var(--border)"}`,
        borderRadius: 16,
        padding: "14px 16px",
        cursor: "pointer",
        transition: "background 80ms",
      }}
    >
      {/* Card top */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        {match.live ? (
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <LiveDot />
            <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: "1.2px", color: "#22c55e", textTransform: "uppercase" }}>
              Live
            </span>
          </div>
        ) : (
          <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: 1, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Completed · {match.ago}
          </span>
        )}
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{match.info}</span>
      </div>

      {/* Teams */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        {/* Home */}
        <div style={{ flex: 1 }}>
          <div style={{
            fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 800,
            color: "var(--text-primary)", letterSpacing: "0.3px",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          }}>
            {match.home.name}
          </div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 900, lineHeight: 1, marginTop: 2 }}>
            <span style={{ color: match.winner === "home" ? "var(--accent)" : "var(--text-primary)" }}>
              {match.home.runs}
            </span>
            <span style={{ color: "var(--text-muted)", fontSize: 16 }}>/{match.home.wickets}</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>
            {match.home.overs} ov{match.home.batting ? " (batting)" : ""}
          </div>
        </div>

        {/* VS divider */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <div style={{ width: 1, height: 20, background: "var(--border)" }} />
          <span style={{ fontSize: 10, color: "var(--text-muted)", fontWeight: 600 }}>VS</span>
          <div style={{ width: 1, height: 20, background: "var(--border)" }} />
        </div>

        {/* Away */}
        <div style={{ flex: 1, textAlign: "right" }}>
          <div style={{
            fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 800,
            color: "var(--text-primary)",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          }}>
            {match.away.name}
          </div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 900, lineHeight: 1, marginTop: 2 }}>
            <span style={{ color: match.winner === "away" ? "var(--accent)" : "var(--text-primary)" }}>
              {match.away.runs}
            </span>
            <span style={{ color: "var(--text-muted)", fontSize: 16 }}>/{match.away.wickets}</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>
            {match.away.overs} ov
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{
        marginTop: 10, paddingTop: 10,
        borderTop: "1px solid var(--border)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        {match.live ? (
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            REQ: <span style={{ color: "#f59e0b", fontWeight: 700 }}>{match.reqRR}/ov</span>
            {" · "}{match.reqBalls}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            <span style={{ color: "var(--accent)", fontWeight: 700 }}>
              {match.winner === "home" ? match.home.name : match.away.name} won
            </span>
            {" "}{match.result}
          </div>
        )}
        <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
          {match.live ? "Watch live →" : "Scorecard →"}
        </div>
      </div>
    </div>
  );
};

// ─── BottomNav ────────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { icon: "🏏", label: "Score", key: "score" },
  { icon: "🕐", label: "History", key: "history" },
  { icon: "📊", label: "Stats", key: "stats" },
  { icon: "👤", label: "Profile", key: "profile" },
];

const BottomNav = ({ active, onChange }) => (
  <div style={{
    background: "var(--surface-1)",
    borderTop: "1px solid var(--border)",
    display: "flex",
    padding: "10px 0 max(16px, env(safe-area-inset-bottom))",
    flexShrink: 0,
  }}>
    {NAV_ITEMS.map(({ icon, label, key }) => {
      const isActive = active === key;
      return (
        <div
          key={key}
          onPointerDown={() => onChange(key)}
          style={{
            flex: 1,
            display: "flex", flexDirection: "column",
            alignItems: "center", gap: 4,
            cursor: "pointer", padding: "4px 0",
          }}
        >
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: isActive ? "var(--accent)" : "transparent",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 17, transition: "background 100ms",
            filter: isActive ? "none" : "grayscale(1) opacity(0.5)",
          }}>
            {icon}
          </div>
          <span style={{
            fontSize: 10, fontWeight: 600, letterSpacing: "0.3px",
            color: isActive ? "var(--accent)" : "var(--text-muted)",
          }}>
            {label}
          </span>
        </div>
      );
    })}
  </div>
);

// ─── Sample data — replace with API response ───────────────────────────────────
const SAMPLE_MATCHES = [
  {
    id: "m1", live: true, info: "6 ov · Bengaluru",
    home: { name: "STREET WOLVES", runs: 87, wickets: 3, overs: "6.0", batting: false },
    away: { name: "GULLY KINGS",   runs: 62, wickets: 4, overs: "4.3", batting: true },
    reqRR: "8.33", reqBalls: "15 off 9b",
  },
  {
    id: "m2", live: true, info: "10 ov · Koramangala",
    home: { name: "TITANS",  runs: 146, wickets: 4, overs: "10.0", batting: false },
    away: { name: "WOLVES",  runs: 118, wickets: 6, overs: "8.2",  batting: true },
    reqRR: "17.33", reqBalls: "29 off 10b",
  },
  {
    id: "m3", live: false, ago: "2h ago", info: "Indiranagar",
    home: { name: "COBRAS", runs: 188, wickets: 4, overs: "19.2" },
    away: { name: "STORM",  runs: 184, wickets: 6, overs: "20.0" },
    winner: "home", result: "by 6 wickets",
  },
];

// ─── HomePage ─────────────────────────────────────────────────────────────────
export default function HomePage({ onStartMatch, onCustomize }) {
  const [activeNav, setActiveNav] = useState("score");
  const [primaryPressed, setPrimaryPressed] = useState(false);
  const activeCount = useCountUp(2400, 400);

  const handleStart = useCallback(() => {
    setPrimaryPressed(true);
    setTimeout(() => {
      setPrimaryPressed(false);
      onStartMatch?.();
    }, 120);
  }, [onStartMatch]);

  return (
    <>
      <style>{STYLES}</style>
      <div style={{
        background: "var(--bg)",
        minHeight: "100dvh",
        maxWidth: 430,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}>

        {/* ── Header ── */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "20px 20px 0", flexShrink: 0,
        }}>
          <span style={{
            fontSize: 20, fontWeight: 900,
            fontFamily: "var(--font-display)",
            color: "var(--accent)", letterSpacing: 1,
          }}>
            CRICKTAP
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            {["🔔", "👤"].map((icon, i) => (
              <div key={i} style={{
                width: 38, height: 38, borderRadius: 10,
                background: "var(--surface-2)",
                border: "1.5px solid var(--border)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 15, cursor: "pointer",
              }}>
                {icon}
              </div>
            ))}
          </div>
        </div>

        {/* ── Scrollable body ── */}
        <div style={{
          flex: 1, overflowY: "auto", overflowX: "hidden",
          WebkitOverflowScrolling: "touch",
          paddingBottom: 100,
        }}>

          {/* Hero */}
          <div style={{ padding: "32px 20px 24px", animation: "fadeUp 300ms ease-out both" }}>
            <div style={{
              fontSize: 11, fontWeight: 600, letterSpacing: 2,
              color: "var(--text-muted)", textTransform: "uppercase",
              marginBottom: 6,
            }}>
              Kinetic performance command
            </div>
            <div style={{
              fontFamily: "var(--font-display)",
              fontSize: 56, fontWeight: 900, fontStyle: "italic",
              lineHeight: 0.92, letterSpacing: -1, color: "var(--text-primary)",
            }}>
              ELITE<br />
              <span style={{ color: "var(--accent)" }}>SCORING.</span>
            </div>
            <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.5 }}>
              Score your match in seconds. Share it instantly.
            </div>
          </div>

          {/* CTA */}
          <div style={{
            padding: "0 20px 24px",
            display: "flex", flexDirection: "column", gap: 10,
            animation: "fadeUp 300ms 80ms ease-out both",
          }}>
            <button
              onPointerDown={handleStart}
              style={{
                height: 62, background: "var(--accent)",
                borderRadius: 16,
                display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
                fontFamily: "var(--font-display)",
                fontSize: 20, fontWeight: 900, letterSpacing: 1, color: "#000",
                transform: primaryPressed ? "scale(0.97)" : "scale(1)",
                transition: "transform 80ms, background 80ms",
              }}
            >
              START MATCH
              <span style={{ fontSize: 20, animation: "boltPulse 2s ease-in-out infinite" }}>⚡</span>
            </button>
            <button
              onPointerDown={onCustomize}
              style={{
                height: 54, background: "transparent",
                border: "1.5px solid var(--border)",
                borderRadius: 16,
                fontFamily: "var(--font-display)",
                fontSize: 16, fontWeight: 700, letterSpacing: 1,
                color: "var(--text-primary)",
              }}
            >
              CUSTOMIZE MATCH
            </button>
          </div>

          {/* Stats */}
          <div style={{
            margin: "0 20px 24px",
            display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10,
            animation: "fadeUp 300ms 140ms ease-out both",
          }}>
            {[
              { label: "Active matches", value: activeCount },
              { label: "Avg score", value: <span>142 <span style={{ fontSize: 16, color: "var(--text-muted)", fontWeight: 700 }}>runs</span></span> },
            ].map(({ label, value }, i) => (
              <div key={i} style={{
                background: "var(--surface-2)",
                border: "1.5px solid var(--border)",
                borderRadius: 14, padding: "14px 16px",
              }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: "1.2px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 4 }}>
                  {label}
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 32, fontWeight: 900, color: "var(--text-primary)", lineHeight: 1 }}>
                  {value}
                </div>
              </div>
            ))}
          </div>

          {/* Live matches */}
          <div style={{ animation: "fadeUp 300ms 200ms ease-out both" }}>
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "0 20px 12px",
            }}>
              <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: "1.5px", color: "var(--text-muted)", textTransform: "uppercase" }}>
                Live now
              </span>
              <span style={{ fontSize: 12, color: "var(--accent)", fontWeight: 600, cursor: "pointer" }}>
                See all →
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 20px" }}>
              {SAMPLE_MATCHES.map((match) => (
                <MatchCard key={match.id} match={match} />
              ))}
            </div>
          </div>

        </div>

        {/* ── Bottom nav ── */}
        <BottomNav active={activeNav} onChange={setActiveNav} />

      </div>
    </>
  );
}