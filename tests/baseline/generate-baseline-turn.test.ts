import { describe, expect, it } from "vitest";
import { generateBaselineTurn } from "../../src/baseline/generate-baseline-turn.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("generateBaselineTurn", () => {
  it("returns narration and model metadata without kernel state", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const client = new ScriptedModelClient([
      "The unlocked drawer opens beneath your hand.",
    ]);

    const turn = await generateBaselineTurn(
      client,
      seed,
      [],
      "I open the unlocked drawer.",
    );

    expect(turn).toEqual({
      playerInput: "I open the unlocked drawer.",
      narration: "The unlocked drawer opens beneath your hand.",
      model: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    });
  });

  it("rejects whitespace-only input before calling the model", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const client = new ScriptedModelClient(["This response must not be used."]);

    await expect(generateBaselineTurn(client, seed, [], "  \n  ")).rejects.toThrow(
      "Player input cannot be empty",
    );
  });
});
