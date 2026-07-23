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
  resumeRunId?: string;
};

export async function runLongEvaluation(
  config: LongEvaluationConfig,
): Promise<BaselineRun> {
  if (!Number.isInteger(config.turns) || config.turns < 1) {
    throw new Error("Long evaluation turns must be a positive integer");
  }

  let run = config.resumeRunId
    ? await config.service.resume(config.resumeRunId, config.seed)
    : await config.service.start(config.seed, {
        objective: config.objective,
        horizon: config.turns,
      });
  if (
    !run.evaluation ||
    run.evaluation.objective !== config.objective ||
    run.evaluation.horizon !== config.turns
  ) {
    throw new Error(
      `Run ${run.id} does not match requested evaluation objective and horizon`,
    );
  }

  while (run.turns.length < config.turns) {
    const action = await config.policy.nextAction({
      seed: config.seed,
      opening: run.opening,
      turns: run.turns,
      objective: config.objective,
    });
    run = await config.service.play(
      run.id,
      config.seed,
      action.text,
      action.metadata,
    );
  }

  return config.service.complete(run.id);
}
