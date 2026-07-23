import type { ModelMetadata } from "../model/model-client.js";

export type TranscriptTurn = {
  index: number;
  playerInput: string;
  narration: string;
  model: ModelMetadata;
  playerModel?: ModelMetadata;
};

export type GeneratedTurn = Omit<TranscriptTurn, "index">;

export type RunEvaluationContext = {
  objective: string;
  horizon: number;
};

export type BaselineRun = {
  schemaVersion: 1;
  id: string;
  engine: "baseline";
  promptVersion: "baseline-v1";
  worldSeedId: string;
  worldSeedVersion: number;
  worldTitle: string;
  opening: string;
  createdAt: string;
  updatedAt: string;
  status: "active" | "completed";
  turns: TranscriptTurn[];
  evaluation?: RunEvaluationContext;
};
