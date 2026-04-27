import { useEffect, useRef } from "react";
import { connectSocket, disconnectSocket } from "../socket/socket";
import { useMatchStore } from "../store/matchStore";

export function useSocket(matchId, { isScorer = false } = {}) {
  const hasJoined = useRef(false);

  const setMatchData      = useMatchStore((s) => s.setMatchData);
  const applyRemoteBall   = useMatchStore((s) => s.applyRemoteBall);
  const applyRemoteUndo   = useMatchStore((s) => s.applyRemoteUndo);
  const startInningsBreak = useMatchStore((s) => s.startInningsBreak);
  const endMatch          = useMatchStore((s) => s.endMatch);

  useEffect(() => {
    if (!matchId) return;

    const socket = connectSocket();

    socket.emit("join_match", { matchId });
    hasJoined.current = true;

    socket.on("match_state", setMatchData);
    socket.on("ball",        applyRemoteBall);
    socket.on("undo",        applyRemoteUndo);
    socket.on("innings_break", startInningsBreak);
    socket.on("match_ended", (data) => endMatch(data?.scorecard));

    return () => {
      socket.off("match_state");
      socket.off("ball");
      socket.off("undo");
      socket.off("innings_break");
      socket.off("match_ended");
      if (!isScorer) disconnectSocket();
    };
  }, [matchId]);
}

// Scorer emits — called directly from ScorePage actions
export function emitBall(entry, editToken) {
  connectSocket().emit("ball", { ...entry, editToken });
}

export function emitUndo(ballId, editToken) {
  connectSocket().emit("undo", { ballId, editToken });
}

export function emitEndMatch(matchId, editToken) {
  connectSocket().emit("end_match", { matchId, editToken });
}

export function emitStartSecondInnings(matchId, editToken) {
  connectSocket().emit("start_second_innings", { matchId, editToken });
}