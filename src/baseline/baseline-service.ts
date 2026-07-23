import { randomUUID } from "node:crypto";
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient, ModelMetadata } from "../model/model-client.js";
import { FileRunStore } from "./file-run-store.js";
import { generateBaselineTurn } from "./generate-baseline-turn.js";
import type { BaselineRun, RunEvaluationContext } from "./types.js";

export class BaselineService {
  constructor(
    private readonly client: ModelClient,
    private readonly store: FileRunStore,
    private readonly createId: () => string = randomUUID,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async start(
    seed: WorldSeed,
    evaluation?: RunEvaluationContext,
  ): Promise<BaselineRun> {
    const timestamp = this.now().toISOString();
    const run: BaselineRun = {
      schemaVersion: 1,
      id: this.createId(),
      engine: "baseline",
      promptVersion: "baseline-v1",
      worldSeedId: seed.id,
      worldSeedVersion: seed.version,
      worldTitle: seed.title,
      opening: seed.opening,
      createdAt: timestamp,
      updatedAt: timestamp,
      status: "active",
      turns: [],
      ...(evaluation ? { evaluation } : {}),
    };
    await this.store.create(run);
    return run;
  }

  async play(
    runId: string,
    seed: WorldSeed,
    playerInput: string,
    playerModel?: ModelMetadata,
  ): Promise<BaselineRun> {
    const run = await this.resume(runId, seed);

    const generated = await generateBaselineTurn(
      this.client,
      seed,
      run.turns,
      playerInput,
    );
    const updated: BaselineRun = {
      ...run,
      updatedAt: this.now().toISOString(),
      turns: [
        ...run.turns,
        {
          index: run.turns.length + 1,
          ...generated,
          ...(playerModel ? { playerModel } : {}),
        },
      ],
    };
    await this.store.save(updated);
    return updated;
  }

  async resume(runId: string, seed: WorldSeed): Promise<BaselineRun> {
    const run = await this.store.load(runId);
    if (run.status !== "active") {
      throw new Error(`Run ${runId} is ${run.status} and cannot be resumed`);
    }
    if (run.worldSeedId !== seed.id) {
      throw new Error(`Run ${runId} uses ${run.worldSeedId}, not ${seed.id}`);
    }
    if (run.worldSeedVersion !== seed.version) {
      throw new Error(
        `Run ${runId} uses ${run.worldSeedId} version ${run.worldSeedVersion}, not version ${seed.version}`,
      );
    }
    return run;
  }

  async complete(runId: string): Promise<BaselineRun> {
    const run = await this.store.load(runId);
    if (run.status !== "active") {
      throw new Error(`Run ${runId} is ${run.status} and cannot be completed`);
    }
    if (run.evaluation && run.turns.length !== run.evaluation.horizon) {
      throw new Error(
        `Run ${runId} has ${run.turns.length} of ${run.evaluation.horizon} evaluation turns`,
      );
    }

    const completed: BaselineRun = {
      ...run,
      status: "completed",
      updatedAt: this.now().toISOString(),
    };
    await this.store.save(completed);
    return completed;
  }
}
