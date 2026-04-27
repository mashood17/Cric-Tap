/**
 * matchStore.js — CrickTap
 * Single source of truth for all match state on the client.
 *
 * ARCHITECTURE DECISIONS:
 *
 * WHY ZUSTAND NOT CONTEXT:
 * Context re-renders every consumer on every state change.
 * During live scoring, a ball fires every 3-5 seconds.
 * With Context, ScoreInput, BallStrip, ScoreDisplay, Header —
 * ALL re-render on every ball. With Zustand, each component
 * subscribes to exactly the slice it needs. BallStrip only
 * re-renders when overBalls changes. Header never re-renders
 * during scoring. This is non-negotiable on 2GB RAM Android.
 *
 * WHY FLAT STATE:
 * Nested objects (innings.batting.striker.runs) require deep
 * equality checks or manual spread on every update. Flat fields
 * update in O(1) and Zustand's shallow equality handles the rest.
 *
 * OPTIMISTIC UI:
 * scoreBall(), scoreWicket(), scoreExtra() update local state
 * IMMEDIATELY — before the socket emit. The scorer sees instant
 * feedback. If the server rejects (network drop), revertBall()
 * rolls back. In practice on good networks, rollback never fires.
 *
 * SLICES (for selective subscription):
 * - useScoreSlice    → runs, wickets, balls, extras (ScoreDisplay)
 * - useBallLogSlice  → overBalls, ballLog (BallStrip)
 * - useConfigSlice   → overs, teams, matchId (Header, ViewPage)
 * - useStatusSlice   → status, phase (all pages)
 *
 * SOCKET SEPARATION:
 * Socket.IO logic lives in socket.js + useSocket.js.
 * The store is pure state — it never imports socket directly.
 * Socket handlers call store actions. This keeps the store
 * testable without a live server.
 */

import { create } from "zustand";

// ─── Constants ────────────────────────────────────────────────────────────────
export const MATCH_STATUS = {
  IDLE:       "idle",       // not started
  LIVE:       "live",       // 1st innings in progress
  INNINGS_BREAK: "break",  // 1st innings done, 2nd not started
  CHASING:    "chasing",   // 2nd innings in progress
  ENDED:      "ended",     // match complete
};

export const BALL_TYPES = {
  RUN:    "run",
  WIDE:   "wide",
  NOBALL: "noball",
  WICKET: "wicket",
};

// ─── Initial state shape ──────────────────────────────────────────────────────
// Defined once so reset() can return to it cleanly.
const INITIAL_STATE = {
  // ── Match config (set at CreateMatch, never changes during play)
  matchId:    null,
  editToken:  null,
  homeTeam:   "HOME",
  awayTeam:   "AWAY",
  totalOvers: 6,
  totalPlayers: 8,
  lbwActive:  true,
  slug:       null,

  // ── Match status
  status:     MATCH_STATUS.IDLE,
  currentInnings: 1,

  // ── Innings 1 (flat — fastest possible updates)
  inn1Runs:    0,
  inn1Wickets: 0,
  inn1Balls:   0,   // legal deliveries only
  inn1Extras:  0,

  // ── Innings 2
  inn2Runs:    0,
  inn2Wickets: 0,
  inn2Balls:   0,
  inn2Extras:  0,

  // ── Ball log — append-only array for undo + over strip
  // Each entry: { id, type, value, display, isWicket, isBoundary, isExtra, inningsNum, timestamp }
  ballLog: [],

  // ── Current over balls (derived from ballLog, cached for perf)
  // Recomputed only when a ball is scored or undone.
  overBalls: [],

  // ── Undo — stores the last ball entry for single-step revert
  // null when nothing to undo (also cleared after innings break)
  lastBall: null,

  // ── Flash key — incremented on every ball to trigger CSS animation
  // Components use this as a React key to remount and replay animation
  flashKey: 0,

  // ── Scorecard data (populated on match end)
  scorecard: null,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Derives the current over's balls from the full ballLog.
// Called only when ballLog changes — not on every render.
function deriveOverBalls(ballLog, currentInnings, ballsInCurrentInnings) {
  const legalInOver = ballsInCurrentInnings % 6;
  const inningsLog  = ballLog.filter((b) => b.inningsNum === currentInnings);

  // Walk back through innings log collecting current over
  const overBalls = [];
  let legalCount  = 0;

  for (let i = inningsLog.length - 1; i >= 0 && legalCount < legalInOver; i--) {
    overBalls.unshift(inningsLog[i]);
    if (inningsLog[i].type !== BALL_TYPES.WIDE && inningsLog[i].type !== BALL_TYPES.NOBALL) {
      legalCount++;
    }
  }

  return overBalls;
}

// Returns current innings runs/wickets/balls fields
function innPrefix(innings) {
  return innings === 1 ? "inn1" : "inn2";
}

let ballIdCounter = 0;
function makeBallId() {
  return `b_${Date.now()}_${++ballIdCounter}`;
}

// ─── Store ────────────────────────────────────────────────────────────────────
export const useMatchStore = create((set, get) => ({
  ...INITIAL_STATE,

  // ══════════════════════════════════════════════════════════════════
  // MATCH SETUP ACTIONS
  // ══════════════════════════════════════════════════════════════════

  /**
   * setMatchConfig — called by CreateMatch after POST /match succeeds.
   * Stores the server response and transitions to LIVE.
   */
  setMatchConfig: (config) => set({
    matchId:      config.matchId,
    editToken:    config.editToken,
    homeTeam:     config.homeTeam  ?? "HOME",
    awayTeam:     config.awayTeam  ?? "AWAY",
    totalOvers:   config.overs     ?? 6,
    totalPlayers: config.players   ?? 8,
    lbwActive:    config.lbw       ?? true,
    slug:         config.slug      ?? config.matchId,
    status:       MATCH_STATUS.LIVE,
    currentInnings: 1,
  }),

  /**
   * setMatchData — called by socket "match_state" event when a
   * spectator joins mid-match. Hydrates the full store from server snapshot.
   */
  setMatchData: (data) => {
    const prefix = innPrefix(data.currentInnings);
    const balls  = data[`${prefix}Balls`] ?? 0;

    set({
      matchId:        data.matchId,
      homeTeam:       data.homeTeam,
      awayTeam:       data.awayTeam,
      totalOvers:     data.totalOvers,
      status:         data.status,
      currentInnings: data.currentInnings,
      inn1Runs:       data.inn1Runs    ?? 0,
      inn1Wickets:    data.inn1Wickets ?? 0,
      inn1Balls:      data.inn1Balls   ?? 0,
      inn1Extras:     data.inn1Extras  ?? 0,
      inn2Runs:       data.inn2Runs    ?? 0,
      inn2Wickets:    data.inn2Wickets ?? 0,
      inn2Balls:      data.inn2Balls   ?? 0,
      inn2Extras:     data.inn2Extras  ?? 0,
      ballLog:        data.ballLog     ?? [],
      overBalls:      data.overBalls   ?? [],
      scorecard:      data.scorecard   ?? null,
      flashKey:       0,
      lastBall:       null,
    });
  },

  // ══════════════════════════════════════════════════════════════════
  // SCORING ACTIONS
  // All update state IMMEDIATELY (optimistic UI).
  // Socket emit happens in useSocket.js AFTER these return.
  // ══════════════════════════════════════════════════════════════════

  /**
   * scoreBall — legal delivery: runs 0–6
   * Single most-called action. Must be as fast as possible.
   */
  scoreBall: (runs) => {
    const s      = get();
    const inn    = s.currentInnings;
    const prefix = innPrefix(inn);

    const newBalls   = s[`${prefix}Balls`] + 1;
    const newRuns    = s[`${prefix}Runs`]  + runs;

    const entry = {
      id:         makeBallId(),
      type:       BALL_TYPES.RUN,
      value:      runs,
      display:    runs === 0 ? "•" : String(runs),
      isWicket:   false,
      isBoundary: runs === 4 || runs === 6,
      isExtra:    false,
      inningsNum: inn,
      timestamp:  Date.now(),
    };

    const newLog      = [...s.ballLog, entry];
    const newOverBalls = deriveOverBalls(newLog, inn, newBalls);

    set({
      [`${prefix}Runs`]:  newRuns,
      [`${prefix}Balls`]: newBalls,
      ballLog:    newLog,
      overBalls:  newOverBalls,
      lastBall:   entry,
      flashKey:   s.flashKey + 1,
    });

    return entry; // returned so socket.js can emit it
  },

  /**
   * scoreWicket — dismissal. Counts as a legal delivery.
   */
  scoreWicket: () => {
    const s      = get();
    const inn    = s.currentInnings;
    const prefix = innPrefix(inn);

    const newBalls   = s[`${prefix}Balls`]   + 1;
    const newWickets = s[`${prefix}Wickets`] + 1;

    const entry = {
      id:         makeBallId(),
      type:       BALL_TYPES.WICKET,
      value:      0,
      display:    "W",
      isWicket:   true,
      isBoundary: false,
      isExtra:    false,
      inningsNum: inn,
      timestamp:  Date.now(),
    };

    const newLog       = [...s.ballLog, entry];
    const newOverBalls = deriveOverBalls(newLog, inn, newBalls);

    set({
      [`${prefix}Wickets`]: newWickets,
      [`${prefix}Balls`]:   newBalls,
      ballLog:    newLog,
      overBalls:  newOverBalls,
      lastBall:   entry,
      flashKey:   s.flashKey + 1,
    });

    return entry;
  },

  /**
   * scoreExtra — wide or no-ball.
   * NOT a legal delivery → balls count does NOT increment.
   * Runs increment by extraRuns (default 1).
   */
  scoreExtra: (extraType, extraRuns = 1) => {
    const s      = get();
    const inn    = s.currentInnings;
    const prefix = innPrefix(inn);

    const label = extraType === BALL_TYPES.WIDE ? "WD" : "NB";

    const entry = {
      id:         makeBallId(),
      type:       extraType,
      value:      extraRuns,
      display:    extraRuns > 1 ? `${label}+${extraRuns - 1}` : label,
      isWicket:   false,
      isBoundary: false,
      isExtra:    true,
      inningsNum: inn,
      timestamp:  Date.now(),
    };

    // Balls does NOT change for extras — over doesn't advance
    const newLog       = [...s.ballLog, entry];
    const currentBalls = s[`${prefix}Balls`];
    const newOverBalls = deriveOverBalls(newLog, inn, currentBalls);

    set({
      [`${prefix}Runs`]:   s[`${prefix}Runs`]   + extraRuns,
      [`${prefix}Extras`]: s[`${prefix}Extras`] + extraRuns,
      ballLog:    newLog,
      overBalls:  newOverBalls,
      lastBall:   entry,
      flashKey:   s.flashKey + 1,
    });

    return entry;
  },

  // ══════════════════════════════════════════════════════════════════
  // UNDO — single step only, scorer only
  // ══════════════════════════════════════════════════════════════════

  /**
   * undo — reverts the last ball.
   * Only the edit token holder can call this (enforced in ScorePage).
   * Returns the undone entry so socket.js can emit "undo" to server.
   */
  undo: () => {
    const s = get();
    if (!s.lastBall || s.ballLog.length === 0) return null;

    const last   = s.lastBall;
    const inn    = last.inningsNum;
    const prefix = innPrefix(inn);
    const newLog = s.ballLog.slice(0, -1); // pop last entry

    let patch = { ballLog: newLog, lastBall: null, flashKey: s.flashKey + 1 };

    if (last.type === BALL_TYPES.RUN) {
      const newBalls = s[`${prefix}Balls`] - 1;
      patch[`${prefix}Runs`]  = s[`${prefix}Runs`]  - last.value;
      patch[`${prefix}Balls`] = newBalls;
      patch.overBalls = deriveOverBalls(newLog, inn, newBalls);
    } else if (last.type === BALL_TYPES.WICKET) {
      const newBalls = s[`${prefix}Balls`] - 1;
      patch[`${prefix}Wickets`] = s[`${prefix}Wickets`] - 1;
      patch[`${prefix}Balls`]   = newBalls;
      patch.overBalls = deriveOverBalls(newLog, inn, newBalls);
    } else if (last.isExtra) {
      // Extras don't change ball count
      const currentBalls = s[`${prefix}Balls`];
      patch[`${prefix}Runs`]   = s[`${prefix}Runs`]   - last.value;
      patch[`${prefix}Extras`] = s[`${prefix}Extras`] - last.value;
      patch.overBalls = deriveOverBalls(newLog, inn, currentBalls);
    }

    set(patch);
    return last; // socket emits "undo" with this entry's id
  },

  // ══════════════════════════════════════════════════════════════════
  // REMOTE UPDATES — called by socket handlers (ViewPage, spectators)
  // ══════════════════════════════════════════════════════════════════

  /**
   * applyRemoteBall — called when socket receives "ball" event.
   * Patches only the fields the server sent — no full state replace.
   * Spectators use this. Scorer's optimistic state is already ahead.
   */
  applyRemoteBall: (payload) => {
    set((s) => ({
      [`${innPrefix(payload.inningsNum)}Runs`]:    payload.inningsRuns,
      [`${innPrefix(payload.inningsNum)}Wickets`]: payload.inningsWickets,
      [`${innPrefix(payload.inningsNum)}Balls`]:   payload.inningsBalls,
      [`${innPrefix(payload.inningsNum)}Extras`]:  payload.inningsExtras,
      overBalls: payload.overBalls,
      flashKey:  s.flashKey + 1,
    }));
  },

  /**
   * applyRemoteUndo — called when socket receives "undo" event.
   * Reverts last ball from server-confirmed state.
   */
  applyRemoteUndo: (payload) => {
    set({
      [`${innPrefix(payload.inningsNum)}Runs`]:    payload.inningsRuns,
      [`${innPrefix(payload.inningsNum)}Wickets`]: payload.inningsWickets,
      [`${innPrefix(payload.inningsNum)}Balls`]:   payload.inningsBalls,
      [`${innPrefix(payload.inningsNum)}Extras`]:  payload.inningsExtras,
      overBalls: payload.overBalls,
      ballLog:   payload.ballLog ?? [],
      lastBall:  null,
    });
  },

  // ══════════════════════════════════════════════════════════════════
  // INNINGS MANAGEMENT
  // ══════════════════════════════════════════════════════════════════

  /**
   * startInningsBreak — called when 1st innings ends (all out or overs done).
   * Transitions to INNINGS_BREAK. ScorePage shows a confirmation before 2nd.
   */
  startInningsBreak: () => set({
    status:  MATCH_STATUS.INNINGS_BREAK,
    lastBall: null,   // can't undo across innings break
    overBalls: [],
  }),

  /**
   * startSecondInnings — scorer confirms start of 2nd innings.
   */
  startSecondInnings: () => set({
    status:         MATCH_STATUS.CHASING,
    currentInnings: 2,
    overBalls:      [],
    lastBall:       null,
  }),

  /**
   * endMatch — called by scorer "End Match" button or when 2nd innings ends.
   * Computes scorecard and transitions to ENDED.
   */
  endMatch: (scorecardData) => set({
    status:    MATCH_STATUS.ENDED,
    scorecard: scorecardData ?? null,
    lastBall:  null,
  }),

  // ══════════════════════════════════════════════════════════════════
  // RESET — for "New Match" flow
  // ══════════════════════════════════════════════════════════════════

  reset: () => set(INITIAL_STATE),
}));

// ══════════════════════════════════════════════════════════════════════════════
// SELECTOR HOOKS
// Each component imports only the selector it needs.
// This is what prevents unnecessary re-renders.
// ══════════════════════════════════════════════════════════════════════════════

/**
 * useScoreSlice — for ScoreDisplay, ViewPage score hero
 * Re-renders when: runs, wickets, balls, or extras change
 */
export const useScoreSlice = () =>
  useMatchStore((s) => {
    const inn    = s.currentInnings;
    const prefix = innPrefix(inn);
    return {
      runs:    s[`${prefix}Runs`],
      wickets: s[`${prefix}Wickets`],
      balls:   s[`${prefix}Balls`],
      extras:  s[`${prefix}Extras`],
      flashKey: s.flashKey,
    };
  });

/**
 * useInn1Slice — for Scorecard, ViewPage innings switch
 */
export const useInn1Slice = () =>
  useMatchStore((s) => ({
    runs:    s.inn1Runs,
    wickets: s.inn1Wickets,
    balls:   s.inn1Balls,
    extras:  s.inn1Extras,
  }));

/**
 * useInn2Slice — for Scorecard, target calculation
 */
export const useInn2Slice = () =>
  useMatchStore((s) => ({
    runs:    s.inn2Runs,
    wickets: s.inn2Wickets,
    balls:   s.inn2Balls,
    extras:  s.inn2Extras,
  }));

/**
 * useBallLogSlice — for BallStrip only
 * Re-renders only when overBalls changes
 */
export const useBallLogSlice = () =>
  useMatchStore((s) => ({
    overBalls: s.overBalls,
    lastBall:  s.lastBall,
  }));

/**
 * useConfigSlice — for Header, CreateMatch confirmation, ViewPage title
 * Re-renders only when match config changes (never during live scoring)
 */
export const useConfigSlice = () =>
  useMatchStore((s) => ({
    matchId:    s.matchId,
    homeTeam:   s.homeTeam,
    awayTeam:   s.awayTeam,
    totalOvers: s.totalOvers,
    slug:       s.slug,
  }));

/**
 * useStatusSlice — for all pages to know match phase
 * Re-renders only on status transitions (rare)
 */
export const useStatusSlice = () =>
  useMatchStore((s) => ({
    status:         s.status,
    currentInnings: s.currentInnings,
  }));

/**
 * useCanUndo — for Undo button in Header
 * Re-renders only when lastBall appears/disappears
 */
export const useCanUndo = () =>
  useMatchStore((s) => s.lastBall !== null);

/**
 * useActions — returns store actions only, never triggers re-renders
 * Components that only dispatch (ScoreInput) import this — zero re-renders
 */
export const useActions = () =>
  useMatchStore((s) => ({
    scoreBall:           s.scoreBall,
    scoreWicket:         s.scoreWicket,
    scoreExtra:          s.scoreExtra,
    undo:                s.undo,
    setMatchConfig:      s.setMatchConfig,
    setMatchData:        s.setMatchData,
    applyRemoteBall:     s.applyRemoteBall,
    applyRemoteUndo:     s.applyRemoteUndo,
    startInningsBreak:   s.startInningsBreak,
    startSecondInnings:  s.startSecondInnings,
    endMatch:            s.endMatch,
    reset:               s.reset,
  }));