import crypto from "crypto";
import Match from "../models/Match.model.js";

const SLUG_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

function makeId(len = 6) {
  let s = "";
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) s += SLUG_CHARS[bytes[i] % SLUG_CHARS.length];
  return s;
}

function makeSlug() {
  return `${makeId(3)}-${makeId(3)}`;
}

// POST /api/match
export async function createMatch(req, res) {
  try {
    const { homeTeam, awayTeam, overs, players, lbw } = req.body;

    const matchId  = makeId(8);
    const slug     = makeSlug();
    const editToken = crypto.randomBytes(24).toString("hex");

    const match = await Match.create({
      matchId,
      slug,
      editToken,
      homeTeam:     homeTeam  || "HOME",
      awayTeam:     awayTeam  || "AWAY",
      totalOvers:   overs     || 6,
      totalPlayers: players   || 8,
      lbwActive:    lbw       ?? true,
      status:       "live",
    });

    res.status(201).json({
      matchId:   match.matchId,
      slug:      match.slug,
      editToken, // only time token is sent to client
      homeTeam:  match.homeTeam,
      awayTeam:  match.awayTeam,
      overs:     match.totalOvers,
      players:   match.totalPlayers,
      lbw:       match.lbwActive,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/match/:matchId
export async function getMatch(req, res) {
  try {
    const match = await Match.findOne({ matchId: req.params.matchId });
    if (!match) return res.status(404).json({ error: "Match not found" });

    res.json(publicMatchView(match));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/match/slug/:slug
export async function getMatchBySlug(req, res) {
  try {
    const match = await Match.findOne({ slug: req.params.slug });
    if (!match) return res.status(404).json({ error: "Match not found" });

    res.json(publicMatchView(match));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// Strips editToken before sending to any client
export function publicMatchView(match) {
  return {
    matchId:        match.matchId,
    slug:           match.slug,
    homeTeam:       match.homeTeam,
    awayTeam:       match.awayTeam,
    totalOvers:     match.totalOvers,
    status:         match.status,
    currentInnings: match.currentInnings,
    inn1Runs:       match.inn1Runs,
    inn1Wickets:    match.inn1Wickets,
    inn1Balls:      match.inn1Balls,
    inn1Extras:     match.inn1Extras,
    inn2Runs:       match.inn2Runs,
    inn2Wickets:    match.inn2Wickets,
    inn2Balls:      match.inn2Balls,
    inn2Extras:     match.inn2Extras,
    ballLog:        match.ballLog,
    scorecard:      match.scorecard,
  };
}