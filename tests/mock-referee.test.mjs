import assert from "node:assert/strict";
import test from "node:test";

import {
  openingTurn,
  resolveMockTurn,
} from "../lib/referee/mock-referee.mjs";

test("opens in a concrete playable scene", () => {
  assert.equal(openingTurn.speaker, "world");
  assert.match(openingTurn.body, /Vesper Station/);
  assert.match(openingTurn.body, /Mara Venn/);
});

test("NEXT and SKIP advance through distinct deterministic beats", async () => {
  const next = await resolveMockTurn({
    action: "NEXT",
    kind: "next",
    turnNumber: 1,
  });
  const skip = await resolveMockTurn({
    action: "SKIP",
    kind: "skip",
    turnNumber: 1,
  });

  assert.notEqual(next.body, skip.body);
  assert.match(next.body, /clock/i);
  assert.match(skip.body, /concourse/i);
});

test("an action receives a deterministic scene-specific response", async () => {
  const turn = await resolveMockTurn({
    action: "I inspect the envelope.",
    kind: "action",
    turnNumber: 2,
  });

  assert.match(turn.body, /envelope/i);
  assert.equal(turn.eyebrow, "Local referee · turn 2");
});

test("rejects unsupported command kinds", async () => {
  await assert.rejects(
    resolveMockTurn({
      action: "WAIT",
      kind: "wait",
      turnNumber: 1,
    }),
    /Unsupported referee command/,
  );
});
