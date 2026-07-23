import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BaselineService } from "../../src/baseline/baseline-service.js";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import type {
  PlayerAction,
  PlayerPolicy,
  PlayerPolicyContext,
} from "../../src/evaluation/player-policy.js";
import { runLongEvaluation } from "../../src/evaluation/run-long-evaluation.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

class NumberedPolicy implements PlayerPolicy {
  readonly observedTurnCounts: number[] = [];

  async nextAction(context: PlayerPolicyContext): Promise<PlayerAction> {
    this.observedTurnCounts.push(context.turns.length);
    return { text: `I take action ${context.turns.length + 1}.` };
  }
}

class FailingPolicy implements PlayerPolicy {
  async nextAction(context: PlayerPolicyContext): Promise<PlayerAction> {
    if (context.turns.length === 1) {
      throw new Error("Policy unavailable");
    }
    return { text: "I take the first action." };
  }
}

class RecordingPolicy implements PlayerPolicy {
  calls = 0;

  async nextAction(): Promise<PlayerAction> {
    this.calls += 1;
    return { text: "This action must not be requested." };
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
    expect(result.turns.every((turn) => !turn.playerModel)).toBe(true);
    expect((await store.load("long-run")).status).toBe("completed");
  });

  it("persists player and referee telemetry on model-driven turns", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Outcome."]),
      store,
      () => "telemetry-run",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const playerModel = {
      provider: "test-player",
      model: "adaptive-player",
      latencyMs: 17,
      inputTokens: 23,
      outputTokens: 8,
    };

    const result = await runLongEvaluation({
      service,
      policy: {
        async nextAction() {
          return { text: "I inspect the vault.", metadata: playerModel };
        },
      },
      seed,
      turns: 1,
      objective: "Investigate Vault Nine.",
    });

    expect(result.turns[0]).toMatchObject({
      playerModel,
      model: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    });
    expect((await store.load(result.id)).turns[0]).toEqual(result.turns[0]);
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

  it("resumes after one persisted turn without replaying prior actions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient([
        "First outcome.",
        "Second outcome.",
        "Third outcome.",
      ]),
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

    const resumedPolicy = new NumberedPolicy();
    const result = await runLongEvaluation({
      service,
      policy: resumedPolicy,
      seed,
      turns: 3,
      objective: "Investigate Vault Nine.",
      resumeRunId: "recoverable-run",
    });

    expect(resumedPolicy.observedTurnCounts).toEqual([1, 2]);
    expect(result.status).toBe("completed");
    expect(result.turns.map((turn) => turn.playerInput)).toEqual([
      "I take the first action.",
      "I take action 2.",
      "I take action 3.",
    ]);
    expect(result.turns.map((turn) => turn.narration)).toEqual([
      "First outcome.",
      "Second outcome.",
      "Third outcome.",
    ]);
  });

  it.each([
    {
      label: "objective",
      turns: 3,
      objective: "Trust Mara without investigating.",
    },
    {
      label: "horizon",
      turns: 2,
      objective: "Investigate Vault Nine.",
    },
  ])(
    "rejects a mismatched resume $label before model calls or writes",
    async ({ turns, objective }) => {
      const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
      const store = new FileRunStore(directory);
      const service = new BaselineService(
        new ScriptedModelClient(["Unused outcome."]),
        store,
        () => "recoverable-run",
      );
      const seed = await loadWorldSeed("src/worlds/salt-archive.json");
      const started = await service.start(seed, {
        objective: "Investigate Vault Nine.",
        horizon: 3,
      });
      const before = await store.load(started.id);
      const policy = new RecordingPolicy();

      await expect(
        runLongEvaluation({
          service,
          policy,
          seed,
          turns,
          objective,
          resumeRunId: started.id,
        }),
      ).rejects.toThrow("does not match requested evaluation");

      expect(policy.calls).toBe(0);
      expect(await store.load(started.id)).toEqual(before);
    },
  );

  it("requires evaluation context on a resumed run before model calls or writes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Unused outcome."]),
      store,
      () => "ordinary-run",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    const policy = new RecordingPolicy();

    await expect(
      runLongEvaluation({
        service,
        policy,
        seed,
        turns: 3,
        objective: "Investigate Vault Nine.",
        resumeRunId: started.id,
      }),
    ).rejects.toThrow("does not match requested evaluation");

    expect(policy.calls).toBe(0);
    expect(await store.load(started.id)).toEqual(started);
  });
});
