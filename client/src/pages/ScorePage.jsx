/**
 * ScorePage.jsx — CrickTap
 *
 * PERFORMANCE DECISIONS:
 * - Zustand slice: ScoreInput only subscribes to what it renders.
 *   No re-render on unrelated state changes (bowler name, batting stats).
 * - React.memo on ScoreInput + BallStrip: never re-renders unless
 *   their specific slice changes.
 * - No useEffect for score updates — state is updated synchronously
 *   in the action, UI reflects instantly (optimistic).
 * - No animation on button tap — 0ms feedback is the animation.
 * - All tap targets >= 56px tall. Bottom row >= 64px.
 * - Font loaded via @import inside component style tag so no layout shift.
 */

import { useState, useCallback, memo, useMemo } from "react";
import { create } from "zustand";

// ─── Zustand store ────────────────────────────────────────────────────────────
// Flat structure. Every scorer action touches exactly one field.
// ballLog is append-only — undo just pops the last entry and reverts.

const useMatchStore = create((set, get) => ({
  runs: 0,
  wickets: 0,
  balls: 0,          // legal deliveries only
  totalBalls: 0,     // includes extras
  extras: 0,
  overs: 6,          // match overs setting
  ballLog: [],       // [{type, value, display}]

  // Single action for a legal delivery (runs 0-6)
  scoreBall: (runs) => {
    set((s) => {
      const newBalls = s.balls + 1;
      const entry = {
        type: "run",
        value: runs,
        display: runs === 0 ? "•" : String(runs),
        isWicket: false,
        isBoundary: runs === 4 || runs === 6,
      };
      return {
        runs: s.runs + runs,
        balls: newBalls,
        totalBalls: s.totalBalls + 1,
        ballLog: [...s.ballLog, entry],
      };
    });
  },

  scoreWicket: () => {
    set((s) => {
      const newBalls = s.balls + 1;
      const entry = { type: "wicket", value: 0, display: "W", isWicket: true };
      return {
        wickets: s.wickets + 1,
        balls: newBalls,
        totalBalls: s.totalBalls + 1,
        ballLog: [...s.ballLog, entry],
      };
    });
  },

  scoreExtra: (extraType, runs = 1) => {
    // Extras: wide / no-ball — NOT a legal delivery, ball count unchanged
    set((s) => {
      const label = extraType === "wide" ? "WD" : "NB";
      const entry = {
        type: "extra",
        value: runs,
        display: label,
        isExtra: true,
        extraType,
      };
      return {
        runs: s.runs + runs,
        extras: s.extras + runs,
        totalBalls: s.totalBalls + 1,
        ballLog: [...s.ballLog, entry],
      };
    });
  },

  // Undo: pop last ball and revert state
  undo: () => {
    set((s) => {
      if (s.ballLog.length === 0) return s;
      const log = [...s.ballLog];
      const last = log.pop();

      if (last.type === "run") {
        return {
          runs: s.runs - last.value,
          balls: s.balls - 1,
          totalBalls: s.totalBalls - 1,
          ballLog: log,
        };
      }
      if (last.type === "wicket") {
        return {
          wickets: s.wickets - 1,
          balls: s.balls - 1,
          totalBalls: s.totalBalls - 1,
          ballLog: log,
        };
      }
      if (last.type === "extra") {
        return {
          runs: s.runs - last.value,
          extras: s.extras - last.value,
          totalBalls: s.totalBalls - 1,
          ballLog: log,
        };
      }
      return s;
    });
  },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatOvers = (balls, totalOvers) => {
  const completedOvers = Math.floor(balls / 6);
  const ballsInOver = balls % 6;
  return `${completedOvers}.${ballsInOver}`;
};

// Last 6 balls of current over from ballLog
const useCurrentOverBalls = () => {
  const ballLog = useMatchStore((s) => s.ballLog);
  const balls = useMatchStore((s) => s.balls);

  return useMemo(() => {
    const ballsInOver = balls % 6;

    const overBalls = [];
    let legalCount = 0;

    for (let i = ballLog.length - 1; i >= 0 && legalCount < ballsInOver; i--) {
      overBalls.unshift(ballLog[i]);
      if (ballLog[i].type !== "extra") legalCount++;
    }

    return overBalls;
  }, [ballLog, balls]);
};

// ─── BallChip ─────────────────────────────────────────────────────────────────
// Single ball in the "this over" strip. Memoized — only re-renders when
// the specific ball entry changes (they never do — log is append-only).

const BallChip = memo(({ ball }) => {
  let bg = "var(--chip-default)";
  let color = "var(--text-primary)";
  let border = "transparent";

  if (ball.isWicket) {
    bg = "var(--chip-wicket)";
    color = "#fff";
  } else if (ball.isBoundary) {
    bg = ball.value === 6 ? "var(--accent)" : "transparent";
    color = ball.value === 6 ? "#000" : "var(--accent)";
    border = ball.value === 4 ? "var(--accent)" : "transparent";
  } else if (ball.isExtra) {
    bg = "transparent";
    color = "var(--text-muted)";
    border = "var(--text-muted)";
  }

  return (
    <div
      style={{
        width: 36,
        height: 36,
        borderRadius: "50%",
        background: bg,
        color,
        border: `1.5px solid ${border}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 13,
        fontWeight: 700,
        fontFamily: "var(--font-display)",
        flexShrink: 0,
      }}
    >
      {ball.display}
    </div>
  );
});

// ─── BallStrip ────────────────────────────────────────────────────────────────
// "This over" row. Memoized. Shows up to 6 balls + empty placeholders.

const BallStrip = memo(() => {
  const overBalls = useCurrentOverBalls();
  const overs = useMatchStore((s) => s.overs);
  const balls = useMatchStore((s) => s.balls);
  const oversDone = Math.floor(balls / 6);

  // Empty slots for balls not yet bowled in this over
  const legalInOver = balls % 6;
  const emptySlots = 6 - legalInOver;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 8 }}>
        <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, letterSpacing: 1, textTransform: "uppercase" }}>
          This over
        </span>
        <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: "auto" }}>
          Ov {oversDone + 1}/{overs}
        </span>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {overBalls.map((ball, i) => (
          <BallChip key={i} ball={ball} />
        ))}
        {Array.from({ length: emptySlots }).map((_, i) => (
          <div
            key={`empty-${i}`}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              border: "1.5px solid var(--border)",
              flexShrink: 0,
            }}
          />
        ))}
      </div>
    </div>
  );
});

// ─── ScoreInput ───────────────────────────────────────────────────────────────
// The most critical component. Every tap here must feel instant.
// Memoized. Only re-renders when overs changes (never during a match).
// Button press state is local — no store update needed for visual feedback.

const RUN_BUTTONS = [
  { runs: 0, label: "0", sub: "DOT" },
  { runs: 1, label: "1", sub: "SINGLE" },
  { runs: 2, label: "2", sub: "DOUBLE" },
  { runs: 3, label: "3", sub: "TRIPLE" },
  { runs: 4, label: "4", sub: "BOUNDARY", accent: true },
  { runs: 6, label: "6", sub: "MAXIMUM", accent: true },
];

const ScoreInput = memo(() => {
  const scoreBall = useMatchStore((s) => s.scoreBall);
  const scoreWicket = useMatchStore((s) => s.scoreWicket);
  const [pressed, setPressed] = useState(null);
  const [showExtras, setShowExtras] = useState(false);
  const scoreExtra = useMatchStore((s) => s.scoreExtra);

  // Tap handler — update store immediately, reset pressed after 120ms
  const handleRun = useCallback(
    (runs) => {
      setPressed(runs);
      scoreBall(runs);
      setTimeout(() => setPressed(null), 120);
    },
    [scoreBall]
  );

  const handleWicket = useCallback(() => {
    setPressed("W");
    scoreWicket();
    setTimeout(() => setPressed(null), 120);
  }, [scoreWicket]);

  if (showExtras) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600, letterSpacing: 1, textAlign: "center", textTransform: "uppercase" }}>
          Select extra type
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {[
            { type: "wide", label: "WIDE", runs: 1 },
            { type: "noball", label: "NO BALL", runs: 1 },
            { type: "wide", label: "WIDE +2", runs: 2 },
            { type: "wide", label: "WIDE +4", runs: 4 },
          ].map((ex) => (
            <button
              key={ex.label}
              onClick={() => {
                scoreExtra(ex.type, ex.runs);
                setShowExtras(false);
              }}
              style={{
                height: 64,
                background: "var(--surface-2)",
                border: "1.5px solid var(--border)",
                borderRadius: 12,
                color: "var(--text-primary)",
                fontSize: 15,
                fontWeight: 700,
                fontFamily: "var(--font-display)",
                cursor: "pointer",
                letterSpacing: 0.5,
              }}
            >
              {ex.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowExtras(false)}
          style={{
            height: 52,
            background: "transparent",
            border: "1.5px solid var(--border)",
            borderRadius: 12,
            color: "var(--text-muted)",
            fontSize: 14,
            fontWeight: 600,
            fontFamily: "var(--font-display)",
            cursor: "pointer",
          }}
        >
          CANCEL
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Run grid: 3 columns × 2 rows */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        {RUN_BUTTONS.map(({ runs, label, sub, accent }) => {
          const isPressed = pressed === runs;
          return (
            <button
              key={runs}
              onPointerDown={() => handleRun(runs)}
              style={{
                height: 80,
                background: isPressed
                  ? accent
                    ? "var(--accent)"
                    : "var(--surface-3)"
                  : accent
                  ? runs === 6
                    ? "var(--accent)"
                    : "transparent"
                  : "var(--surface-2)",
                border: accent && runs === 4
                  ? `2px solid var(--accent)`
                  : "1.5px solid var(--border)",
                borderRadius: 14,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                cursor: "pointer",
                transform: isPressed ? "scale(0.96)" : "scale(1)",
                transition: "transform 80ms",
                WebkitTapHighlightColor: "transparent",
                touchAction: "manipulation",
              }}
            >
              <span
                style={{
                  fontSize: 32,
                  fontWeight: 800,
                  fontFamily: "var(--font-display)",
                  color: accent && runs === 6
                    ? "#000"
                    : accent
                    ? "var(--accent)"
                    : "var(--text-primary)",
                  lineHeight: 1,
                }}
              >
                {label}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  letterSpacing: 1,
                  color: accent && runs === 6 ? "#00000088" : "var(--text-muted)",
                  fontFamily: "var(--font-body)",
                }}
              >
                {sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* Extras + Wicket row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <button
          onPointerDown={() => setShowExtras(true)}
          style={{
            height: 56,
            background: "var(--surface-2)",
            border: "1.5px solid var(--border)",
            borderRadius: 14,
            color: "var(--text-primary)",
            fontSize: 14,
            fontWeight: 700,
            fontFamily: "var(--font-display)",
            letterSpacing: 0.5,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            WebkitTapHighlightColor: "transparent",
            touchAction: "manipulation",
          }}
        >
          <span style={{ fontSize: 16 }}>↺</span> EXTRAS
        </button>
        <button
          onPointerDown={handleWicket}
          style={{
            height: 56,
            background: pressed === "W" ? "#7f1d1d" : "var(--wicket-bg)",
            border: "1.5px solid var(--wicket-border)",
            borderRadius: 14,
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            fontFamily: "var(--font-display)",
            letterSpacing: 0.5,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            WebkitTapHighlightColor: "transparent",
            touchAction: "manipulation",
          }}
        >
          <span style={{ fontSize: 16 }}>✕</span> WICKET
        </button>
      </div>
    </div>
  );
});

// ─── ScoreDisplay ─────────────────────────────────────────────────────────────
// Top section: score + overs. Two separate selectors so each
// re-renders independently — runs change more often than overs.

const ScoreDisplay = () => {
  const runs = useMatchStore((s) => s.runs);
  const wickets = useMatchStore((s) => s.wickets);
  const balls = useMatchStore((s) => s.balls);
  const overs = useMatchStore((s) => s.overs);
  const extras = useMatchStore((s) => s.extras);

  const oversStr = formatOvers(balls, overs);
  const crr = balls > 0 ? ((runs / balls) * 6).toFixed(2) : "0.00";
  const isMatchOver = Math.floor(balls / 6) >= overs;

  return (
    <div>
      {/* Live badge */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: isMatchOver ? "var(--text-muted)" : "#22c55e",
          boxShadow: isMatchOver ? "none" : "0 0 0 3px #22c55e33",
        }} />
        <span style={{
          fontSize: 11, fontWeight: 600, letterSpacing: 1.5,
          color: "var(--text-muted)", textTransform: "uppercase",
        }}>
          {isMatchOver ? "INNINGS COMPLETE" : "LIVE MATCH"}
        </span>
      </div>

      {/* Main score */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 4 }}>
        <div>
          <span style={{
            fontSize: 72, fontWeight: 900, fontFamily: "var(--font-display)",
            color: "var(--text-primary)", lineHeight: 1, letterSpacing: -2,
          }}>
            {runs}
          </span>
          <span style={{
            fontSize: 40, fontWeight: 700, fontFamily: "var(--font-display)",
            color: "var(--text-muted)", lineHeight: 1,
          }}>
            /{wickets}
          </span>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{
            fontSize: 32, fontWeight: 800, fontFamily: "var(--font-display)",
            color: "var(--text-primary)", lineHeight: 1,
          }}>
            {oversStr}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, letterSpacing: 0.5, marginTop: 2 }}>
            OVERS
          </div>
        </div>
      </div>

      {/* CRR + Extras strip */}
      <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
        <div style={{
          background: "var(--surface-2)", borderRadius: 8,
          padding: "6px 12px", display: "flex", gap: 8, alignItems: "center",
        }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, letterSpacing: 0.5 }}>CRR</span>
          <span style={{ fontSize: 15, fontWeight: 700, fontFamily: "var(--font-display)", color: "var(--text-primary)" }}>{crr}</span>
        </div>
        <div style={{
          background: "var(--surface-2)", borderRadius: 8,
          padding: "6px 12px", display: "flex", gap: 8, alignItems: "center",
        }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, letterSpacing: 0.5 }}>EXTRAS</span>
          <span style={{ fontSize: 15, fontWeight: 700, fontFamily: "var(--font-display)", color: "var(--text-primary)" }}>{extras}</span>
        </div>
      </div>
    </div>
  );
};

// ─── Header ───────────────────────────────────────────────────────────────────

const Header = () => {
  const undo = useMatchStore((s) => s.undo);
  const canUndo = useMatchStore((s) => s.ballLog.length > 0);

  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "16px 20px 0",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: "var(--surface-2)",
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer",
        }}>
          <span style={{ fontSize: 16, color: "var(--text-primary)" }}>☰</span>
        </div>
        <span style={{
          fontSize: 18, fontWeight: 900, fontFamily: "var(--font-display)",
          color: "var(--accent)", letterSpacing: 1,
        }}>
          CRICKTAP
        </span>
      </div>

      {/* Undo — single tap, always visible if there's history */}
      <button
        onPointerDown={undo}
        disabled={!canUndo}
        style={{
          width: 44, height: 44, borderRadius: 12,
          background: canUndo ? "var(--surface-2)" : "transparent",
          border: canUndo ? "1.5px solid var(--border)" : "1.5px solid transparent",
          color: canUndo ? "var(--text-primary)" : "var(--border)",
          fontSize: 18, cursor: canUndo ? "pointer" : "default",
          display: "flex", alignItems: "center", justifyContent: "center",
          transition: "opacity 100ms",
          WebkitTapHighlightColor: "transparent",
        }}
        title="Undo last ball"
      >
        ↩
      </button>
    </div>
  );
};

// ─── Divider ──────────────────────────────────────────────────────────────────

const Divider = () => (
  <div style={{ height: 1, background: "var(--border)", margin: "0 -20px" }} />
);

// ─── ScorePage ────────────────────────────────────────────────────────────────
// Root layout. Fixed viewport height. No scroll. Everything fits on screen.
// Score at top, buttons locked to bottom — one thumb, zero thinking.

export default function ScorePage() {
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=DM+Sans:wght@400;500;600&display=swap');

        :root {
          --bg:           #0d0d0d;
          --surface-1:    #141414;
          --surface-2:    #1c1c1c;
          --surface-3:    #282828;
          --border:       #2a2a2a;
          --accent:       #c8ff00;
          --accent-dim:   #c8ff0022;
          --text-primary: #f0f0f0;
          --text-muted:   #666;
          --chip-default: #1c1c1c;
          --chip-wicket:  #991b1b;
          --wicket-bg:    #3b0a0a;
          --wicket-border:#7f1d1d;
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
        }
      `}</style>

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
        <Header />

        {/* ── Score display ── */}
        <div style={{ padding: "20px 20px 0" }}>
          <ScoreDisplay />
        </div>

        {/* ── Spacer — pushes scoring controls to bottom ── */}
        <div style={{ flex: 1, minHeight: 16 }} />

        {/* ── This over strip ── */}
        <div style={{ padding: "0 20px 16px" }}>
          <BallStrip />
        </div>

        <Divider />

        {/* ── Scoring controls — bottom, thumb zone ── */}
        <div style={{
          padding: "16px 20px",
          background: "var(--surface-1)",
          paddingBottom: "max(20px, env(safe-area-inset-bottom))",
        }}>
          <ScoreInput />
        </div>
      </div>
    </>
  );
}