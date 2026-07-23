import type { TranscriptTurn } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";

export type PlayerPolicyContext = {
  seed: WorldSeed;
  opening: string;
  turns: TranscriptTurn[];
  objective: string;
};

export interface PlayerPolicy {
  nextAction(context: PlayerPolicyContext): Promise<string>;
}
