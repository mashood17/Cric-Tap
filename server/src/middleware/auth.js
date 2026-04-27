import Match from "../models/Match.model.js";

export async function validateEditToken(matchId, editToken) {
  const match = await Match.findOne({ matchId }).select("+editToken");
  if (!match) return { valid: false, reason: "match_not_found" };
  if (match.editToken !== editToken) return { valid: false, reason: "invalid_token" };
  return { valid: true, match };
}