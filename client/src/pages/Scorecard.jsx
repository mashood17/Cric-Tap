/**
 * Scorecard.jsx — CrickTap
 * End-of-match scorecard. Full batting + bowling tables. Share image.
 *
 * PERFORMANCE DECISIONS:
 * - scorecard image generation is CLIENT-SIDE ONLY via Canvas API.
 *   No server round-trip. Works offline. Instant on any network.
 * - Canvas draw runs in a 600ms deferred setTimeout — never blocks the
 *   paint of the scorecard UI. User sees the screen first.
 * - All table rows are static render from props — no state, no hooks.
 *   Zero re-renders after mount. This screen is read-only.
 * - No heavy libraries (html2canvas, jsPDF etc.) — raw Canvas API is
 *   100x lighter and faster for this use case.
 * - navigator.share() with File for native WhatsApp share on Android.
 *   Falls back to download link if Web Share API unavailable.
 * - Image is 1080×600 — optimised for WhatsApp preview aspect ratio.
 * - useRef for canvas element — no state update on generation, no re-render.
 */

import { useRef, useState, useCallback, memo } from "react";

// ─── CSS ──────────────────────────────────────────────────────────────────────
const STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,700;0,800;0,900;1,900&family=DM+Sans:wght@400;500;600&display=swap');
  :root {
    --bg:#0d0d0d; --surface-1:#141414; --surface-2:#1c1c1c;
    --surface-3:#282828; --border:#2a2a2a; --accent:#c8ff00;
    --text-primary:#f0f0f0; --text-muted:#555;
    --font-display:'Barlow Condensed',sans-serif;
    --font-body:'DM Sans',sans-serif;
  }
  *{box-sizing:border-box;margin:0;padding:0;}
  body{
    background:var(--bg);color:var(--text-primary);
    font-family:var(--font-body);-webkit-font-smoothing:antialiased;
    overscroll-behavior:none;
  }
  button{-webkit-tap-highlight-color:transparent;touch-action:manipulation;user-select:none;outline:none;border:none;cursor:pointer;}
  @keyframes fadeUp{from{opacity:0;transform:translateY(12px);}to{opacity:1;transform:translateY(0);}}
  @keyframes spin{to{transform:rotate(360deg);}}
`;

// ─── Canvas scorecard generator ───────────────────────────────────────────────
// Draws a 1080×600 PNG. WhatsApp-optimised aspect ratio.
// Fonts must be loaded before draw — this is guaranteed since they're used
// in the UI above, so browser has already fetched them.
function drawScorecardToCanvas(canvas, matchData) {
  const W = 1080, H = 600;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const { winner, result, team1, team2, matchInfo } = matchData;

  // Background
  ctx.fillStyle = "#0d0d0d";
  ctx.fillRect(0, 0, W, H);

  // Subtle radial glow top-right
  const glow = ctx.createRadialGradient(W, 0, 0, W, 0, 400);
  glow.addColorStop(0, "#c8ff0012");
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Accent left bar
  ctx.fillStyle = "#c8ff00";
  ctx.fillRect(0, 0, 6, H);

  // Logo
  ctx.fillStyle = "#c8ff00";
  ctx.font = `900 54px "Barlow Condensed", sans-serif`;
  ctx.fillText("CRICKTAP", 40, 70);

  // Match info top-right
  ctx.fillStyle = "#444";
  ctx.font = `600 20px "DM Sans", sans-serif`;
  ctx.textAlign = "right";
  ctx.fillText(matchInfo ?? "", W - 40, 50);
  ctx.textAlign = "left";

  // Result headline
  ctx.fillStyle = "#ffffff";
  ctx.font = `italic 900 76px "Barlow Condensed", sans-serif`;
  ctx.fillText(`${winner} — ${result}`, 40, 172);

  // Divider
  ctx.strokeStyle = "#2a2a2a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, 200);
  ctx.lineTo(W - 40, 200);
  ctx.stroke();

  // ── Team 1 (left) ──
  const t1x = 40;
  ctx.fillStyle = "#c8ff00";
  ctx.font = `900 26px "Barlow Condensed", sans-serif`;
  ctx.fillText(team1.name, t1x, 248);

  ctx.fillStyle = "#f0f0f0";
  ctx.font = `900 80px "Barlow Condensed", sans-serif`;
  ctx.fillText(`${team1.runs}/${team1.wickets}`, t1x, 340);

  ctx.fillStyle = "#555";
  ctx.font = `600 20px "DM Sans", sans-serif`;
  ctx.fillText(`${team1.overs} ov  ·  RR ${team1.rr}  ·  Extras ${team1.extras}`, t1x, 368);

  // WON badge
  ctx.fillStyle = "#c8ff00";
  ctx.beginPath();
  ctx.roundRect(t1x, 378, 54, 24, 4);
  ctx.fill();
  ctx.fillStyle = "#000";
  ctx.font = `800 14px "DM Sans", sans-serif`;
  ctx.fillText("WON", t1x + 8, 395);

  // ── VS ──
  ctx.fillStyle = "#2a2a2a";
  ctx.font = `900 36px "Barlow Condensed", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("VS", W / 2, 300);
  ctx.textAlign = "left";

  // ── Team 2 (right) ──
  const t2x = W / 2 + 60;
  ctx.fillStyle = "#555";
  ctx.font = `900 26px "Barlow Condensed", sans-serif`;
  ctx.fillText(team2.name, t2x, 248);

  ctx.fillStyle = "#666";
  ctx.font = `900 80px "Barlow Condensed", sans-serif`;
  ctx.fillText(`${team2.runs}/${team2.wickets}`, t2x, 340);

  ctx.fillStyle = "#444";
  ctx.font = `600 20px "DM Sans", sans-serif`;
  ctx.fillText(`${team2.overs} ov  ·  RR ${team2.rr}`, t2x, 368);

  // ── Footer ──
  ctx.strokeStyle = "#1e1e1e";
  ctx.beginPath();
  ctx.moveTo(40, 430);
  ctx.lineTo(W - 40, 430);
  ctx.stroke();

  ctx.fillStyle = "#333";
  ctx.font = `600 20px "DM Sans", sans-serif`;
  ctx.fillText("cricktap.app  ·  Score your match in 10 seconds  ⚡", 40, 470);

  return canvas;
}

// ─── Pure table components — no state, memo'd ─────────────────────────────────

const BattingTable = memo(({ team, batters, extras }) => (
  <div>
    <div style={{
      fontSize: 11, fontWeight: 600, letterSpacing: "1.5px",
      color: "var(--text-muted)", textTransform: "uppercase",
      marginBottom: 10, paddingBottom: 8,
      borderBottom: "1px solid var(--border)",
      display: "flex", gap: 8,
    }}>
      Batting — <span style={{ color: "var(--accent)" }}>{team}</span>
    </div>
    <div style={{
      background: "var(--surface-1)",
      border: "1.5px solid var(--border)",
      borderRadius: 14, overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        display: "flex", padding: "8px 14px",
        background: "var(--surface-2)",
        borderBottom: "1px solid var(--border)",
      }}>
        {["Batsman","R","B","4s","6s","SR"].map((h, i) => (
          <div key={h} style={{
            flex: i === 0 ? 1 : undefined,
            width: i > 0 ? 36 : undefined,
            textAlign: i > 0 ? "right" : "left",
            fontSize: 10, fontWeight: 600, letterSpacing: 1,
            color: "var(--text-muted)", textTransform: "uppercase",
          }}>
            {h}
          </div>
        ))}
      </div>

      {/* Rows */}
      {batters.map((b, i) => {
        const sr = b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(0) : "0";
        return (
          <div key={b.name} style={{
            display: "flex", alignItems: "flex-start",
            padding: "10px 14px",
            borderBottom: i < batters.length - 1 ? "1px solid var(--border)" : "none",
          }}>
            <div style={{ flex: 1 }}>
              <div style={{
                fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 800,
                color: "var(--text-primary)",
              }}>
                {b.name}
              </div>
              <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 1, fontStyle: "italic" }}>
                {b.how}
              </div>
            </div>
            <div style={{ width: 36, textAlign: "right" }}>
              <div style={{
                fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 800,
                color: b.runs >= 50 ? "var(--accent)" : "var(--text-primary)",
              }}>
                {b.runs}
              </div>
            </div>
            <div style={{ width: 36, textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                {b.balls}
              </div>
            </div>
            <div style={{ width: 36, textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                {b.fours}
              </div>
            </div>
            <div style={{ width: 36, textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                {b.sixes}
              </div>
            </div>
            <div style={{ width: 36, textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>
                {sr}
              </div>
            </div>
          </div>
        );
      })}

      {/* Extras */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "10px 14px",
        background: "var(--surface-2)", borderTop: "1px solid var(--border)",
      }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
          Extras (w:{extras.wides} nb:{extras.noballs})
        </span>
        <span style={{
          fontSize: 14, fontWeight: 700,
          fontFamily: "var(--font-display)", color: "var(--text-primary)",
        }}>
          {extras.total}
        </span>
      </div>
    </div>
  </div>
));

const BowlingTable = memo(({ team, bowlers }) => (
  <div>
    <div style={{
      fontSize: 11, fontWeight: 600, letterSpacing: "1.5px",
      color: "var(--text-muted)", textTransform: "uppercase",
      marginBottom: 10, paddingBottom: 8,
      borderBottom: "1px solid var(--border)",
      display: "flex", gap: 8,
    }}>
      Bowling — <span style={{ color: "var(--accent)" }}>{team}</span>
    </div>
    <div style={{
      background: "var(--surface-1)",
      border: "1.5px solid var(--border)",
      borderRadius: 14, overflow: "hidden",
    }}>
      <div style={{
        display: "flex", padding: "8px 14px",
        background: "var(--surface-2)",
        borderBottom: "1px solid var(--border)",
      }}>
        {["Bowler","O","M","R","W","ER"].map((h, i) => (
          <div key={h} style={{
            flex: i === 0 ? 1 : undefined,
            width: i > 0 ? 34 : undefined,
            textAlign: i > 0 ? "right" : "left",
            fontSize: 10, fontWeight: 600, letterSpacing: 1,
            color: "var(--text-muted)", textTransform: "uppercase",
          }}>
            {h}
          </div>
        ))}
      </div>
      {bowlers.map((b, i) => (
        <div key={b.name} style={{
          display: "flex", alignItems: "center",
          padding: "10px 14px",
          borderBottom: i < bowlers.length - 1 ? "1px solid var(--border)" : "none",
        }}>
          <div style={{ flex: 1 }}>
            <div style={{
              fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 800,
              color: "var(--text-primary)",
            }}>
              {b.name}
            </div>
          </div>
          {[
            `${Math.floor(b.balls / 6)}.${b.balls % 6}`,
            b.maidens,
            b.runs,
          ].map((v, vi) => (
            <div key={vi} style={{ width: 34, textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                {v}
              </div>
            </div>
          ))}
          <div style={{ width: 34, textAlign: "right" }}>
            <div style={{
              fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 900,
              color: b.wickets > 0 ? "var(--accent)" : "var(--text-muted)",
            }}>
              {b.wickets}
            </div>
          </div>
          <div style={{ width: 34, textAlign: "right" }}>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>
              {b.balls > 0 ? ((b.runs / b.balls) * 6).toFixed(1) : "—"}
            </div>
          </div>
        </div>
      ))}
    </div>
  </div>
));

// ─── InningsSummaryCard ────────────────────────────────────────────────────────
const InningsCard = memo(({ innings, isWinner }) => (
  <div style={{
    background: isWinner ? "#0d1a00" : "var(--surface-1)",
    border: `1.5px solid ${isWinner ? "#2a4a00" : "var(--border)"}`,
    borderRadius: 14, padding: 14, flex: 1,
  }}>
    <div style={{
      fontSize: 10, fontWeight: 600, letterSpacing: 1,
      color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 4,
    }}>
      {innings.label}
    </div>
    <div style={{
      fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 900,
      color: "var(--text-primary)", marginBottom: 6,
      display: "flex", alignItems: "center", gap: 6,
    }}>
      {innings.team}
      {isWinner && (
        <span style={{
          fontSize: 9, fontWeight: 700, background: "var(--accent)",
          color: "#000", borderRadius: 4, padding: "2px 5px", letterSpacing: "0.5px",
        }}>
          WON
        </span>
      )}
    </div>
    <div style={{
      fontFamily: "var(--font-display)", fontSize: 34, fontWeight: 900,
      color: isWinner ? "var(--text-primary)" : "var(--text-muted)", lineHeight: 1,
    }}>
      {innings.runs}
      <span style={{ fontSize: 22, color: "var(--text-muted)", fontWeight: 700 }}>
        /{innings.wickets}
      </span>
    </div>
    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
      {innings.overs} overs
    </div>
    <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
        RR: <strong style={{ color: "var(--text-primary)" }}>{innings.rr}</strong>
      </span>
      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
        EX: <strong style={{ color: "var(--text-primary)" }}>{innings.extras}</strong>
      </span>
    </div>
  </div>
));

// ─── Scorecard ────────────────────────────────────────────────────────────────
export default function Scorecard({ matchData, onNewMatch }) {
  const canvasRef    = useRef(null);
  const [generating, setGenerating] = useState(false);

  // matchData shape:
  // {
  //   winner: "TITANS", result: "WIN BY 4 RUNS", matchInfo: "20 overs · Sun 24 Oct",
  //   team1: { name, runs, wickets, overs, rr, extras:{total,wides,noballs} },
  //   team2: { ... },
  //   inn1Batters: [{ name, runs, balls, fours, sixes, how }],
  //   inn2Batters: [...],
  //   inn1Bowlers: [{ name, balls, maidens, runs, wickets }],
  //   inn2Bowlers: [...],
  // }
  const {
    winner, result, matchInfo,
    team1, team2,
    inn1Batters, inn2Batters,
    inn1Bowlers, inn2Bowlers,
  } = matchData;

  // ── Image generation ────────────────────────────────────────────────────────
  // Deferred 600ms so the UI paints first, generating state shows the spinner,
  // then canvas draws and share sheet opens.
  const handleGenerateAndShare = useCallback(() => {
    setGenerating(true);
    setTimeout(() => {
      try {
        const canvas = drawScorecardToCanvas(canvasRef.current, {
          winner, result, matchInfo, team1, team2,
        });
        canvas.toBlob((blob) => {
          const url = URL.createObjectURL(blob);
          const file = new File([blob], "cricktap-scorecard.png", { type: "image/png" });

          const canShareFile = navigator.canShare?.({ files: [file] });

          if (navigator.share && canShareFile) {
            // Native share with file — works on Android Chrome, opens WhatsApp directly
            navigator.share({
              title: "CrickTap Scorecard",
              text: `${winner} — ${result} | cricktap.app`,
              files: [file],
            }).catch(() => triggerDownload(url));
          } else if (navigator.share) {
            // Share URL only (iOS Safari, desktop)
            navigator.share({
              title: "CrickTap Scorecard",
              url: window.location.href,
            }).catch(() => triggerDownload(url));
          } else {
            // Fallback: download PNG
            triggerDownload(url);
          }
          setGenerating(false);
        }, "image/png");
      } catch (e) {
        console.error("Canvas generation failed:", e);
        setGenerating(false);
      }
    }, 600);
  }, [winner, result, matchInfo, team1, team2]);

  const triggerDownload = (url) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = "cricktap-scorecard.png";
    a.click();
  };

  const handleDownload = useCallback(() => {
    const canvas = drawScorecardToCanvas(canvasRef.current, {
      winner, result, matchInfo, team1, team2,
    });
    triggerDownload(canvas.toDataURL("image/png"));
  }, [winner, result, matchInfo, team1, team2]);

  return (
    <>
      <style>{STYLES}</style>

      {/* Hidden canvas — never rendered in DOM, only drawn to */}
      <canvas ref={canvasRef} style={{ display: "none" }} />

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

        {/* Generating overlay */}
        {generating && (
          <div style={{
            position: "absolute", inset: 0,
            background: "#0d0d0dee",
            display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 12,
            zIndex: 10,
          }}>
            <div style={{
              width: 36, height: 36, borderRadius: "50%",
              border: "3px solid var(--border)",
              borderTopColor: "var(--accent)",
              animation: "spin 700ms linear infinite",
            }} />
            <div style={{
              fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 800,
              color: "var(--text-primary)",
            }}>
              Generating image…
            </div>
          </div>
        )}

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
          <button
            onPointerDown={handleGenerateAndShare}
            style={{
              width: 36, height: 36, borderRadius: 10,
              background: "var(--surface-2)", border: "1.5px solid var(--border)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 16, color: "var(--text-primary)",
            }}
          >
            ↗
          </button>
        </div>

        {/* ── Scroll ── */}
        <div style={{
          flex: 1, overflowY: "auto", overflowX: "hidden",
          WebkitOverflowScrolling: "touch",
          paddingBottom: 8,
        }}>

          {/* Result hero */}
          <div style={{
            margin: "20px 20px 0",
            background: "linear-gradient(135deg,#0d1f00 0%,#162800 100%)",
            border: "1.5px solid #2a4a00",
            borderRadius: 20, padding: 20,
            position: "relative", overflow: "hidden",
            animation: "fadeUp 300ms ease-out both",
          }}>
            {/* Decorative glow */}
            <div style={{
              position: "absolute", top: -40, right: -40,
              width: 140, height: 140, borderRadius: "50%",
              background: "radial-gradient(circle,#c8ff0015 0%,transparent 70%)",
              pointerEvents: "none",
            }} />
            <div style={{
              fontSize: 11, fontWeight: 600, letterSpacing: 2,
              color: "var(--accent)", textTransform: "uppercase", marginBottom: 8,
            }}>
              Final Result
            </div>
            <div style={{
              fontFamily: "var(--font-display)", fontSize: 40, fontWeight: 900,
              fontStyle: "italic", lineHeight: 0.95, color: "#fff",
              textTransform: "uppercase",
            }}>
              <span style={{ color: "var(--accent)" }}>{winner}</span><br />
              {result}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              {matchInfo?.split("·").map((m, i) => (
                <span key={i} style={{
                  background: "#ffffff10", borderRadius: 8,
                  padding: "4px 10px", fontSize: 11, color: "#aaa", fontWeight: 600,
                }}>
                  {m.trim()}
                </span>
              ))}
            </div>
          </div>

          {/* Innings summary cards */}
          <div style={{
            display: "flex", gap: 10,
            margin: "12px 20px 0",
            animation: "fadeUp 300ms 60ms ease-out both",
          }}>
            <InningsCard innings={{ label: "1st Innings", ...team1 }} isWinner={team1.name === winner} />
            <InningsCard innings={{ label: "2nd Innings", ...team2 }} isWinner={team2.name === winner} />
          </div>

          {/* Detailed scorecards */}
          {[
            { delay: 80,  comp: <BattingTable team={team1.name} batters={inn1Batters} extras={team1.extras} /> },
            { delay: 100, comp: <BowlingTable team={team2.name} bowlers={inn2Bowlers} /> },
            { delay: 120, comp: <BattingTable team={team2.name} batters={inn2Batters} extras={team2.extras} /> },
            { delay: 140, comp: <BowlingTable team={team1.name} bowlers={inn1Bowlers} /> },
          ].map(({ delay, comp }, i) => (
            <div key={i} style={{
              margin: "16px 20px 0",
              animation: `fadeUp 300ms ${delay}ms ease-out both`,
            }}>
              {comp}
            </div>
          ))}

          <div style={{ height: 12 }} />
        </div>

        {/* ── Bottom CTA ── */}
        <div style={{
          padding: "12px 20px",
          paddingBottom: "max(20px, env(safe-area-inset-bottom))",
          background: "var(--surface-1)",
          borderTop: "1px solid var(--border)",
          flexShrink: 0,
          display: "flex", flexDirection: "column", gap: 10,
        }}>
          {/* Primary — share image */}
          <button
            onPointerDown={handleGenerateAndShare}
            style={{
              width: "100%", height: 58,
              background: "var(--accent)", borderRadius: 16,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
              fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 900,
              letterSpacing: 1, color: "#000",
            }}
          >
            ⬡ SHARE SCORECARD
          </button>

          {/* Secondary row */}
          <div style={{ display: "flex", gap: 10 }}>
            {[
                { label: "⬇ Download", action: handleDownload },
                { label: "🏏 New Match", action: onNewMatch },
            ].map(({ label, action }) => (
                <button
                key={label}
                onPointerDown={action}
                style={{
                    flex: 1,
                    height: 44,
                    borderRadius: 12,
                    background: "var(--surface-2)",
                    border: "1.5px solid var(--border)",
                    fontFamily: "var(--font-display)",
                    fontSize: 15,
                    fontWeight: 700,
                    color: "var(--text-primary)",
                    letterSpacing: "0.5px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                }}
                >
                {label}
                </button>
            ))}
            </div>
        </div>

      </div>
    </>
  );
}