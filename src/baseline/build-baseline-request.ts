import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelRequest } from "../model/model-client.js";
import type { TranscriptTurn } from "./types.js";

export function buildBaselineRequest(
  seed: WorldSeed,
  turns: TranscriptTurn[],
  playerInput: string,
): ModelRequest {
  const rules = seed.immutableRules.map((rule) => `- ${rule}`).join("\n");
  const tone = seed.tone.map((item) => `- ${item}`).join("\n");

  return {
    instructions: [
      `You are the world referee and narrator for ${seed.title}.`,
      seed.premise,
      `The player is ${seed.playerRole}`,
      `Known NPC: ${seed.knownNpc.name}. ${seed.knownNpc.relationship} ${seed.knownNpc.immediateWant}`,
      `Immediate pressure: ${seed.immediatePressure.name}. ${seed.immediatePressure.description}`,
      `Anomaly: ${seed.anomaly}`,
      `Immutable rules:\n${rules}`,
      `Tone:\n${tone}`,
      "Interpret the player's text as attempted action, spoken words, or deliberate thought—not guaranteed outcome.",
      "If no meaningful established obstacle exists, let the attempted action succeed.",
      "Do not invent an obstacle, cost, witness, or reversal merely to create drama.",
      "Respect what each character could know from the visible transcript.",
      "Continue with vivid prose, concrete consequences, and no menus.",
      "Return narration only. Do not expose private reasoning or analysis.",
    ].join("\n\n"),
    messages: [
      { role: "assistant", content: seed.opening },
      ...turns.flatMap((turn) => [
        { role: "user" as const, content: turn.playerInput },
        { role: "assistant" as const, content: turn.narration },
      ]),
      { role: "user", content: playerInput },
    ],
  };
}
