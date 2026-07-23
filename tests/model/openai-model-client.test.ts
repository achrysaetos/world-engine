import { describe, expect, it, vi } from "vitest";
import { OpenAIModelClient } from "../../src/model/openai-model-client.js";

describe("OpenAIModelClient", () => {
  it("maps a request and provider metadata", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "resp_123",
      output_text: "The archive door opens.",
      usage: { input_tokens: 20, output_tokens: 6 },
    });
    const client = new OpenAIModelClient({ create }, "test-model");

    const result = await client.complete({
      instructions: "Run the world.",
      messages: [{ role: "user", content: "Open the door." }],
    });

    expect(create).toHaveBeenCalledWith({
      model: "test-model",
      instructions: "Run the world.",
      input: [{ role: "user", content: "Open the door." }],
    });
    expect(result.text).toBe("The archive door opens.");
    expect(result.metadata).toMatchObject({
      provider: "openai",
      model: "test-model",
      inputTokens: 20,
      outputTokens: 6,
      responseId: "resp_123",
    });
  });

  it("requires both environment variables", () => {
    expect(() => OpenAIModelClient.fromEnv({})).toThrow(
      "OPENAI_API_KEY is required",
    );
    expect(() =>
      OpenAIModelClient.fromEnv({ OPENAI_API_KEY: "test" }),
    ).toThrow("WORLD_ENGINE_MODEL is required");
  });
});
