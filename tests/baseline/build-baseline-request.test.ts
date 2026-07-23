import { describe, expect, it } from "vitest";
import { buildBaselineRequest } from "../../src/baseline/build-baseline-request.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("buildBaselineRequest", () => {
  it("passes the complete transcript and the new action", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const request = buildBaselineRequest(
      seed,
      [
        {
          index: 1,
          playerInput: "I ask Mara about the badge.",
          narration: "Mara slides it closer but does not answer.",
          model: {
            provider: "test",
            model: "test",
            latencyMs: 1,
          },
        },
      ],
      "I inspect the maker's mark.",
    );

    expect(request.instructions).toContain("The Salt Archive");
    expect(request.instructions).toContain("Do not invent an obstacle");
    expect(request.messages).toEqual([
      { role: "assistant", content: seed.opening },
      { role: "user", content: "I ask Mara about the badge." },
      {
        role: "assistant",
        content: "Mara slides it closer but does not answer.",
      },
      { role: "user", content: "I inspect the maker's mark." },
    ]);
  });
});
