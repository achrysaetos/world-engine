import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BaselineService } from "../../src/baseline/baseline-service.js";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import type {
  PlayerPolicy,
  PlayerPolicyContext,
} from "../../src/evaluation/player-policy.js";
import { runLongEvaluation } from "../../src/evaluation/run-long-evaluation.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

class NumberedPolicy implements PlayerPolicy {
  async nextAction(context: PlayerPolicyContext): Promise<string> {
    return `I take action ${context.turns.length + 1}.`;
  }
}

class FailingPolicy implements PlayerPolicy {
  async nextAction(context: PlayerPolicyContext): Promise<string> {
    if (context.turns.length === 1) {
      throw new Error("Policy unavailable");
    }
    return "I take the first action.";
  }
}

describe("runLongEvaluation", () => {
  it("runs exactly the configured number of adaptive turns", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["one", "two", "three"]),
      store,
      () => "long-run",
      () => new Date("2026-07-23T03:00:00.000Z"),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const result = await runLongEvaluation({
      service,
      policy: new NumberedPolicy(),
      seed,
      turns: 3,
      objective: "Investigate Vault Nine.",
    });

    expect(result.evaluation).toEqual({
      objective: "Investigate Vault Nine.",
      horizon: 3,
    });
    expect(result.turns.map((turn) => turn.playerInput)).toEqual([
      "I take action 1.",
      "I take action 2.",
      "I take action 3.",
    ]);
    expect((await store.load("long-run")).status).toBe("completed");
  });

  it.each([0, -1, 1.5, Number.NaN])(
    "rejects an invalid turn count: %s",
    async (turns) => {
      const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
      const store = new FileRunStore(directory);
      const service = new BaselineService(new ScriptedModelClient([]), store);
      const seed = await loadWorldSeed("src/worlds/salt-archive.json");

      await expect(
        runLongEvaluation({
          service,
          policy: new NumberedPolicy(),
          seed,
          turns,
          objective: "Investigate Vault Nine.",
        }),
      ).rejects.toThrow("Long evaluation turns must be a positive integer");
    },
  );

  it("leaves the run active after a policy failure", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["First outcome."]),
      store,
      () => "recoverable-run",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    await expect(
      runLongEvaluation({
        service,
        policy: new FailingPolicy(),
        seed,
        turns: 3,
        objective: "Investigate Vault Nine.",
      }),
    ).rejects.toThrow("Policy unavailable");

    const recovered = await store.load("recoverable-run");
    expect(recovered.status).toBe("active");
    expect(recovered.turns).toHaveLength(1);
    expect(recovered.evaluation).toEqual({
      objective: "Investigate Vault Nine.",
      horizon: 3,
    });
  });
});
