import type { BaselineService } from "../baseline/baseline-service.js";
import type { BaselineRun } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";
import type { PlayerPolicy } from "./player-policy.js";

export type LongEvaluationConfig = {
  service: BaselineService;
  policy: PlayerPolicy;
  seed: WorldSeed;
  turns: number;
  objective: string;
};

export async function runLongEvaluation(
  config: LongEvaluationConfig,
): Promise<BaselineRun> {
  if (!Number.isInteger(config.turns) || config.turns < 1) {
    throw new Error("Long evaluation turns must be a positive integer");
  }

  let run = await config.service.start(config.seed, {
    objective: config.objective,
    horizon: config.turns,
  });
  for (let index = 0; index < config.turns; index += 1) {
    const action = await config.policy.nextAction({
      seed: config.seed,
      opening: run.opening,
      turns: run.turns,
      objective: config.objective,
    });
    run = await config.service.play(run.id, config.seed, action);
  }

  return config.service.complete(run.id);
}
