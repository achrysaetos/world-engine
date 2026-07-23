import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient } from "../model/model-client.js";
import { buildBaselineRequest } from "./build-baseline-request.js";
import type { GeneratedTurn, TranscriptTurn } from "./types.js";

export async function generateBaselineTurn(
  client: ModelClient,
  seed: WorldSeed,
  turns: TranscriptTurn[],
  playerInput: string,
): Promise<GeneratedTurn> {
  const normalizedInput = playerInput.trim();
  if (!normalizedInput) {
    throw new Error("Player input cannot be empty");
  }

  const response = await client.complete(
    buildBaselineRequest(seed, turns, normalizedInput),
  );

  return {
    playerInput: normalizedInput,
    narration: response.text,
    model: response.metadata,
  };
}
