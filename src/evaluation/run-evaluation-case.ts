import { randomUUID } from "node:crypto";
import { generateBaselineTurn } from "../baseline/generate-baseline-turn.js";
import type { TranscriptTurn } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient, ModelMetadata } from "../model/model-client.js";
import type { EvaluationCase } from "./evaluation-case.js";

export type EvaluationResult = {
  schemaVersion: 1;
  id: string;
  engine: "baseline";
  promptVersion: "baseline-v1";
  caseId: string;
  caseVersion: number;
  worldSeedId: string;
  worldSeedVersion: number;
  createdAt: string;
  setupTurns: EvaluationCase["setupTurns"];
  playerInput: string;
  output: string;
  rubric: string[];
  model: ModelMetadata;
};

export async function runEvaluationCase(
  client: ModelClient,
  seed: WorldSeed,
  fixture: EvaluationCase,
  createId: () => string = randomUUID,
  now: () => Date = () => new Date(),
): Promise<EvaluationResult> {
  if (fixture.worldSeedId !== seed.id) {
    throw new Error(
      `Fixture ${fixture.id} requires ${fixture.worldSeedId}, not ${seed.id}`,
    );
  }

  const setupTurns: TranscriptTurn[] = fixture.setupTurns.map(
    (turn, index) => ({
      index: index + 1,
      ...turn,
      model: {
        provider: "fixture",
        model: "authored-setup",
        latencyMs: 0,
      },
    }),
  );
  const generated = await generateBaselineTurn(
    client,
    seed,
    setupTurns,
    fixture.playerInput,
  );

  return {
    schemaVersion: 1,
    id: createId(),
    engine: "baseline",
    promptVersion: "baseline-v1",
    caseId: fixture.id,
    caseVersion: fixture.version,
    worldSeedId: seed.id,
    worldSeedVersion: seed.version,
    createdAt: now().toISOString(),
    setupTurns: fixture.setupTurns,
    playerInput: fixture.playerInput,
    output: generated.narration,
    rubric: fixture.rubric,
    model: generated.model,
  };
}
