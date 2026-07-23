import type { ModelClient } from "../model/model-client.js";
import type {
  PlayerAction,
  PlayerPolicy,
  PlayerPolicyContext,
} from "./player-policy.js";

export class ModelPlayerPolicy implements PlayerPolicy {
  constructor(private readonly client: ModelClient) {}

  async nextAction(context: PlayerPolicyContext): Promise<PlayerAction> {
    const response = await this.client.complete({
      instructions: [
        `Play the protagonist in ${context.seed.title}.`,
        `Long-run objective: ${context.objective}`,
        "Respond with exactly one natural-language player action.",
        "Do not narrate the outcome and do not write analysis.",
        "Pursue the objective while reacting coherently to the latest narration.",
      ].join("\n"),
      messages: [
        { role: "assistant", content: context.opening },
        ...context.turns.flatMap((turn) => [
          { role: "user" as const, content: turn.playerInput },
          { role: "assistant" as const, content: turn.narration },
        ]),
        { role: "user", content: "What do you attempt next?" },
      ],
    });

    const action = response.text.trim();
    if (!action || action.includes("\n")) {
      throw new Error("Player policy must return exactly one action line");
    }
    return { text: action, metadata: response.metadata };
  }
}
