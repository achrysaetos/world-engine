import type { TranscriptTurn } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelMetadata } from "../model/model-client.js";

export type PlayerPolicyContext = {
  seed: WorldSeed;
  opening: string;
  turns: TranscriptTurn[];
  objective: string;
};

export type PlayerAction = {
  text: string;
  metadata?: ModelMetadata;
};

export interface PlayerPolicy {
  nextAction(context: PlayerPolicyContext): Promise<PlayerAction>;
}
