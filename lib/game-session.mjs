import { openingTurn } from "./referee/mock-referee.mjs";

export function createSession() {
  return {
    turns: [openingTurn],
    pending: false,
    error: null,
    retry: null,
    inFlight: null,
    turnNumber: 0,
  };
}

export function submitStarted(session, entry) {
  if (session.pending) {
    return session;
  }

  const playerTurn = {
    id: `player-${session.turnNumber + 1}`,
    speaker: "player",
    eyebrow:
      entry.kind === "action" ? "You" : `You chose ${entry.body}`,
    body: entry.body,
    kind: entry.kind,
  };

  return {
    ...session,
    turns: [...session.turns, playerTurn],
    pending: true,
    error: null,
    retry: null,
    inFlight: entry,
  };
}

export function turnResolved(session, turn) {
  return {
    ...session,
    turns: [...session.turns, turn],
    pending: false,
    error: null,
    retry: null,
    inFlight: null,
    turnNumber: session.turnNumber + 1,
  };
}

export function turnFailed(session, message) {
  return {
    ...session,
    pending: false,
    error: message,
    retry: session.inFlight,
    inFlight: null,
  };
}

export function retryStarted(session) {
  if (session.pending || !session.retry) {
    return session;
  }

  return {
    ...session,
    pending: true,
    error: null,
    inFlight: session.retry,
    retry: null,
  };
}

export function restartSession() {
  return createSession();
}
