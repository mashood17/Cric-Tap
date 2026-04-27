import Match from "../models/Match.model.js";
import { validateEditToken } from "../middleware/auth.js";
import { publicMatchView } from "../controllers/match.controller.js";

const innPrefix = (n) => `inn${n}`;

function deriveOverBalls(ballLog, inningsNum, ballsInInnings) {
  const legalInOver = ballsInInnings % 6;
  const inningsLog  = ballLog.filter((b) => b.inningsNum === inningsNum);
  const overBalls   = [];
  let legalCount    = 0;

  for (let i = inningsLog.length - 1; i >= 0 && legalCount < legalInOver; i--) {
    overBalls.unshift(inningsLog[i]);
    if (inningsLog[i].type !== "wide" && inningsLog[i].type !== "noball") legalCount++;
  }
  return overBalls;
}

export function registerHandlers(io, socket) {

  // ── Join match room ────────────────────────────────────────────────────────
  socket.on("join_match", async ({ matchId }) => {
    if (!matchId) return;
    socket.join(matchId);

    const match = await Match.findOne({ matchId });
    if (!match) return socket.emit("error", { message: "Match not found" });

    socket.emit("match_state", publicMatchView(match));
  });

  // ── Ball scored ───────────────────────────────────────────────────────────
  socket.on("ball", async (payload) => {
    const { matchId, editToken, id, type, value, display,
            isWicket, isBoundary, isExtra, inningsNum, timestamp } = payload;

    const auth = await validateEditToken(matchId, editToken);
    if (!auth.valid) return socket.emit("error", { message: auth.reason });

    const match  = auth.match;
    const prefix = innPrefix(inningsNum);
    const isLegal = type !== "wide" && type !== "noball";

    const ballEntry = { id, type, value, display, isWicket, isBoundary, isExtra, inningsNum, timestamp };

    const update = { $push: { ballLog: ballEntry } };

    if (type === "run" || type === "wicket") {
      update.$inc = {
        [`${prefix}Runs`]:  value,
        [`${prefix}Balls`]: 1,
        ...(isWicket ? { [`${prefix}Wickets`]: 1 } : {}),
      };
    } else {
      update.$inc = {
        [`${prefix}Runs`]:   value,
        [`${prefix}Extras`]: value,
      };
    }

    const updated = await Match.findOneAndUpdate(
      { matchId },
      update,
      { new: true }
    );

    const overBalls = deriveOverBalls(updated.ballLog, inningsNum, updated[`${prefix}Balls`]);

    const broadcastPayload = {
      inningsNum,
      inningsRuns:    updated[`${prefix}Runs`],
      inningsWickets: updated[`${prefix}Wickets`],
      inningsBalls:   updated[`${prefix}Balls`],
      inningsExtras:  updated[`${prefix}Extras`],
      overBalls,
    };

    // Broadcast to all spectators in the room (scorer already updated optimistically)
    socket.to(matchId).emit("ball", broadcastPayload);

    // Check innings/match end conditions
    const oversComplete = updated[`${prefix}Balls`] >= updated.totalOvers * 6;
    const allOut        = updated[`${prefix}Wickets`] >= updated.totalPlayers - 1;

    if (inningsNum === 1 && (oversComplete || allOut)) {
      await Match.findOneAndUpdate({ matchId }, { status: "break" });
      io.to(matchId).emit("innings_break");
      return;
    }

    if (inningsNum === 2) {
      const target  = updated.inn1Runs + 1;
      const chasing = updated.inn2Runs;
      const won     = chasing >= target;
      if (won || oversComplete || allOut) {
        const winner = won ? updated.awayTeam : updated.homeTeam;
        const sc     = buildScorecard(updated, winner);
        await Match.findOneAndUpdate({ matchId }, { status: "ended", scorecard: sc });
        io.to(matchId).emit("match_ended", { scorecard: sc });
      }
    }
  });

  // ── Undo ──────────────────────────────────────────────────────────────────
  socket.on("undo", async ({ matchId, editToken, ballId }) => {
    const auth = await validateEditToken(matchId, editToken);
    if (!auth.valid) return socket.emit("error", { message: auth.reason });

    const match = auth.match;
    const log   = match.ballLog;
    if (!log.length || log[log.length - 1].id !== ballId) return;

    const last   = log[log.length - 1];
    const prefix = innPrefix(last.inningsNum);
    const isLegal = last.type !== "wide" && last.type !== "noball";

    const dec = { $pull: { ballLog: { id: ballId } } };
    dec.$inc  = {};
    dec.$inc[`${prefix}Runs`] = -last.value;
    if (isLegal) dec.$inc[`${prefix}Balls`] = -1;
    if (last.isWicket) dec.$inc[`${prefix}Wickets`] = -1;
    if (last.isExtra)  dec.$inc[`${prefix}Extras`]  = -last.value;

    const updated = await Match.findOneAndUpdate({ matchId }, dec, { new: true });

    const overBalls = deriveOverBalls(
      updated.ballLog, last.inningsNum, updated[`${prefix}Balls`]
    );

    const payload = {
      inningsNum:     last.inningsNum,
      inningsRuns:    updated[`${prefix}Runs`],
      inningsWickets: updated[`${prefix}Wickets`],
      inningsBalls:   updated[`${prefix}Balls`],
      inningsExtras:  updated[`${prefix}Extras`],
      overBalls,
      ballLog:        updated.ballLog,
    };

    io.to(matchId).emit("undo", payload);
  });

  // ── Start second innings ──────────────────────────────────────────────────
  socket.on("start_second_innings", async ({ matchId, editToken }) => {
    const auth = await validateEditToken(matchId, editToken);
    if (!auth.valid) return socket.emit("error", { message: auth.reason });

    await Match.findOneAndUpdate({ matchId }, { status: "chasing", currentInnings: 2 });
    io.to(matchId).emit("innings_break_ended");
  });

  // ── End match (manual) ───────────────────────────────────────────────────
  socket.on("end_match", async ({ matchId, editToken }) => {
    const auth = await validateEditToken(matchId, editToken);
    if (!auth.valid) return socket.emit("error", { message: auth.reason });

    const match  = auth.match;
    const winner = match.inn2Runs > match.inn1Runs ? match.awayTeam : match.homeTeam;
    const sc     = buildScorecard(match, winner);

    await Match.findOneAndUpdate({ matchId }, { status: "ended", scorecard: sc });
    io.to(matchId).emit("match_ended", { scorecard: sc });
  });
}

function buildScorecard(match, winner) {
  const margin = winner === match.homeTeam
    ? `${match.inn1Runs - match.inn2Runs} runs`
    : `${(match.totalPlayers - 1) - match.inn2Wickets} wickets`;

  return {
    winner,
    result:    `WIN BY ${margin.toUpperCase()}`,
    matchInfo: `${match.totalOvers} overs`,
    team1: {
      name:    match.homeTeam,
      runs:    match.inn1Runs,
      wickets: match.inn1Wickets,
      overs:   `${Math.floor(match.inn1Balls / 6)}.${match.inn1Balls % 6}`,
      rr:      match.inn1Balls > 0
                 ? ((match.inn1Runs / match.inn1Balls) * 6).toFixed(2)
                 : "0.00",
      extras: { total: match.inn1Extras, wides: 0, noballs: 0 },
    },
    team2: {
      name:    match.awayTeam,
      runs:    match.inn2Runs,
      wickets: match.inn2Wickets,
      overs:   `${Math.floor(match.inn2Balls / 6)}.${match.inn2Balls % 6}`,
      rr:      match.inn2Balls > 0
                 ? ((match.inn2Runs / match.inn2Balls) * 6).toFixed(2)
                 : "0.00",
      extras: { total: match.inn2Extras, wides: 0, noballs: 0 },
    },
  };
}