import assert from "node:assert/strict";
import test from "node:test";

import {
  createSession,
  restartSession,
  retryStarted,
  submitStarted,
  turnFailed,
  turnResolved,
} from "../lib/game-session.mjs";

const action = {
  kind: "action",
  body: "I inspect the envelope.",
};

test("a new session contains only the curated opening", () => {
  const state = createSession();

  assert.equal(state.turns.length, 1);
  assert.equal(state.turns[0].speaker, "world");
  assert.equal(state.pending, false);
  assert.equal(state.turnNumber, 0);
});

test("a submission records the player attempt and locks the session", () => {
  const state = submitStarted(createSession(), action);

  assert.equal(state.pending, true);
  assert.equal(state.turns.at(-1).speaker, "player");
  assert.equal(state.turns.at(-1).body, action.body);
  assert.deepEqual(state.inFlight, action);
});

test("a pending session ignores duplicate submissions", () => {
  const pending = submitStarted(createSession(), action);
  const duplicate = submitStarted(pending, {
    kind: "next",
    body: "NEXT",
  });

  assert.equal(duplicate, pending);
  assert.equal(duplicate.turns.length, 2);
});

test("a resolved turn clears pending state and advances the turn number", () => {
  const pending = submitStarted(createSession(), action);
  const resolved = turnResolved(pending, {
    id: "world-1",
    speaker: "world",
    eyebrow: "Local referee · turn 1",
    body: "The seal catches the light.",
  });

  assert.equal(resolved.pending, false);
  assert.equal(resolved.turnNumber, 1);
  assert.equal(resolved.turns.at(-1).speaker, "world");
  assert.equal(resolved.inFlight, null);
});

test("a failed turn preserves the attempted action for retry", () => {
  const pending = submitStarted(createSession(), action);
  const failed = turnFailed(pending, "The local referee could not answer.");

  assert.equal(failed.retry.body, action.body);
  assert.equal(failed.error, "The local referee could not answer.");
  assert.equal(failed.pending, false);
});

test("retry locks the session without duplicating the player attempt", () => {
  const failed = turnFailed(
    submitStarted(createSession(), action),
    "The local referee could not answer.",
  );
  const retried = retryStarted(failed);

  assert.equal(retried.pending, true);
  assert.equal(retried.turns.length, 2);
  assert.deepEqual(retried.inFlight, action);
  assert.equal(retried.retry, null);
});

test("restart discards the current transcript and restores the opening", () => {
  const played = turnResolved(
    submitStarted(createSession(), action),
    {
      id: "world-1",
      speaker: "world",
      eyebrow: "Local referee · turn 1",
      body: "The seal catches the light.",
    },
  );

  const restarted = restartSession(played);
  assert.equal(restarted.turns.length, 1);
  assert.equal(restarted.turnNumber, 0);
  assert.equal(restarted.error, null);
});
