import mongoose from "mongoose";

const BallSchema = new mongoose.Schema({
  id:         { type: String, required: true },
  type:       { type: String, enum: ["run", "wide", "noball", "wicket"], required: true },
  value:      { type: Number, required: true },
  display:    { type: String, required: true },
  isWicket:   { type: Boolean, default: false },
  isBoundary: { type: Boolean, default: false },
  isExtra:    { type: Boolean, default: false },
  inningsNum: { type: Number, enum: [1, 2], required: true },
  timestamp:  { type: Number, required: true },
}, { _id: false });

const MatchSchema = new mongoose.Schema({
  matchId:    { type: String, required: true, unique: true, index: true },
  editToken:  { type: String, required: true, select: false }, // never sent to clients
  slug:       { type: String, required: true, unique: true },

  homeTeam:   { type: String, default: "HOME" },
  awayTeam:   { type: String, default: "AWAY" },
  totalOvers: { type: Number, default: 6 },
  totalPlayers: { type: Number, default: 8 },
  lbwActive:  { type: Boolean, default: true },

  status:         { type: String, enum: ["idle","live","break","chasing","ended"], default: "live" },
  currentInnings: { type: Number, enum: [1, 2], default: 1 },

  inn1Runs:    { type: Number, default: 0 },
  inn1Wickets: { type: Number, default: 0 },
  inn1Balls:   { type: Number, default: 0 },
  inn1Extras:  { type: Number, default: 0 },

  inn2Runs:    { type: Number, default: 0 },
  inn2Wickets: { type: Number, default: 0 },
  inn2Balls:   { type: Number, default: 0 },
  inn2Extras:  { type: Number, default: 0 },

  ballLog:    { type: [BallSchema], default: [] },
  scorecard:  { type: mongoose.Schema.Types.Mixed, default: null },
}, {
  timestamps: true,
});

export default mongoose.model("Match", MatchSchema);