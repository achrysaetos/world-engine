import { describe, expect, it } from "vitest";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";

describe("ScriptedModelClient", () => {
  it("returns responses in order with stable metadata", async () => {
    const client = new ScriptedModelClient(["first", "second"]);

    const first = await client.complete({ instructions: "x", messages: [] });
    const second = await client.complete({ instructions: "x", messages: [] });

    expect(first.text).toBe("first");
    expect(second.text).toBe("second");
    expect(first.metadata).toEqual({
      provider: "scripted",
      model: "scripted-model",
      latencyMs: 0,
    });
  });

  it("fails clearly when no response remains", async () => {
    const client = new ScriptedModelClient([]);

    await expect(
      client.complete({ instructions: "x", messages: [] }),
    ).rejects.toThrow("No scripted model response remains");
  });
});
