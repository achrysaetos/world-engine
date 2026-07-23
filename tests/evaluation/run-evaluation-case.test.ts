import { describe, expect, it } from "vitest";
import { loadEvaluationCase } from "../../src/evaluation/evaluation-case.js";
import { runEvaluationCase } from "../../src/evaluation/run-evaluation-case.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("runEvaluationCase", () => {
  it("records the exact fixture and seed provenance", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const fixture = await loadEvaluationCase(
      "eval/cases/unobstructed-action.json",
    );

    const result = await runEvaluationCase(
      new ScriptedModelClient(["The drawer opens."]),
      seed,
      fixture,
      () => "result-1",
      () => new Date("2026-07-23T02:00:00.000Z"),
    );

    expect(result.id).toBe("result-1");
    expect(result.output).toBe("The drawer opens.");
    expect(result.rubric).toEqual(fixture.rubric);
    expect(result.engine).toBe("baseline");
    expect(result).toMatchObject({
      worldSeedId: seed.id,
      worldSeedVersion: seed.version,
      caseVersion: fixture.version,
      setupTurns: fixture.setupTurns,
    });
  });

  it("rejects a fixture for a different world", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const fixture = await loadEvaluationCase(
      "eval/cases/unobstructed-action.json",
    );

    await expect(
      runEvaluationCase(
        new ScriptedModelClient(["This response must not be used."]),
        { ...seed, id: "another-world" },
        fixture,
      ),
    ).rejects.toThrow("requires salt-archive, not another-world");
  });
});
