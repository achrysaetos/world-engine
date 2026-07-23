import { describe, expect, it } from "vitest";
import { ModelPlayerPolicy } from "../../src/evaluation/model-player-policy.js";
import type {
  ModelClient,
  ModelRequest,
  ModelResponse,
} from "../../src/model/model-client.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

class RecordingModelClient implements ModelClient {
  request?: ModelRequest;
  readonly metadata = {
    provider: "test",
    model: "recording",
    latencyMs: 12,
    inputTokens: 34,
    outputTokens: 5,
    responseId: "response-1",
  };

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.request = request;
    return {
      text: "I ask Mara for the truth.",
      metadata: this.metadata,
    };
  }
}

describe("ModelPlayerPolicy", () => {
  it("returns a single trimmed action", async () => {
    const policy = new ModelPlayerPolicy(
      new ScriptedModelClient(["  I ask Mara for the truth.\n"]),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const action = await policy.nextAction({
      seed,
      opening: seed.opening,
      turns: [],
      objective: "Learn why Mara signed the dismissal report.",
    });

    expect(action).toEqual({
      text: "I ask Mara for the truth.",
      metadata: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    });
  });

  it("returns the exact player model metadata", async () => {
    const client = new RecordingModelClient();
    const policy = new ModelPlayerPolicy(client);
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const action = await policy.nextAction({
      seed,
      opening: seed.opening,
      turns: [],
      objective: "Learn why Mara signed the dismissal report.",
    });

    expect(action.metadata).toBe(client.metadata);
  });

  it("provides the complete transcript to the model", async () => {
    const client = new RecordingModelClient();
    const policy = new ModelPlayerPolicy(client);
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    await policy.nextAction({
      seed,
      opening: seed.opening,
      objective: "Learn why Mara signed the dismissal report.",
      turns: [
        {
          index: 1,
          playerInput: "I inspect the ledger.",
          narration: "Mara hides the ledger behind her coat.",
          model: { provider: "test", model: "fixture", latencyMs: 0 },
        },
      ],
    });

    expect(client.request?.messages).toEqual([
      { role: "assistant", content: seed.opening },
      { role: "user", content: "I inspect the ledger." },
      {
        role: "assistant",
        content: "Mara hides the ledger behind her coat.",
      },
      { role: "user", content: "What do you attempt next?" },
    ]);
  });

  it.each(["", "   ", "I ask Mara.\nThen I leave."])(
    "rejects an empty or multiline response: %j",
    async (response) => {
      const policy = new ModelPlayerPolicy(new ScriptedModelClient([response]));
      const seed = await loadWorldSeed("src/worlds/salt-archive.json");

      await expect(
        policy.nextAction({
          seed,
          opening: seed.opening,
          turns: [],
          objective: "Learn why Mara signed the dismissal report.",
        }),
      ).rejects.toThrow("Player policy must return exactly one action line");
    },
  );
});
