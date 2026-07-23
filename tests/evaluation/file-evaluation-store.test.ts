import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileEvaluationStore } from "../../src/evaluation/file-evaluation-store.js";
import type { EvaluationResult } from "../../src/evaluation/run-evaluation-case.js";

const result: EvaluationResult = {
  schemaVersion: 1,
  id: "result-1",
  engine: "baseline",
  promptVersion: "baseline-v1",
  caseId: "unobstructed-action",
  caseVersion: 1,
  worldSeedId: "salt-archive",
  worldSeedVersion: 1,
  createdAt: "2026-07-23T02:00:00.000Z",
  setupTurns: [
    {
      playerInput: "I inspect the intake desk.",
      narration: "The desk is bare except for an unlocked shallow drawer.",
    },
  ],
  playerInput: "I open the drawer.",
  output: "It opens.",
  rubric: ["It opens."],
  model: { provider: "test", model: "test", latencyMs: 1 },
};

describe("FileEvaluationStore", () => {
  it("saves and lists evaluation results", async () => {
    const directory = await mkdtemp(join(tmpdir(), "eval-results-"));
    const store = new FileEvaluationStore(directory);

    await store.save(result);

    expect(await store.list()).toEqual([result]);
  });

  it("rejects unsafe result identifiers", async () => {
    const directory = await mkdtemp(join(tmpdir(), "eval-results-"));
    const store = new FileEvaluationStore(directory);

    await expect(store.save({ ...result, id: "../result" })).rejects.toThrow(
      "Invalid evaluation result id",
    );
  });

  it("does not overwrite an existing evaluation result", async () => {
    const directory = await mkdtemp(join(tmpdir(), "eval-results-"));
    const store = new FileEvaluationStore(directory);

    await store.save(result);

    await expect(store.save(result)).rejects.toThrow("already exists");
    expect(await store.list()).toEqual([result]);
  });
});
