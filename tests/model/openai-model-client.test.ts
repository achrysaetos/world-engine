import { describe, expect, it, vi } from "vitest";
import { OpenAIModelClient } from "../../src/model/openai-model-client.js";

describe("OpenAIModelClient", () => {
  it("maps a structured request and provider metadata", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "resp_123",
      status: "completed",
      output_text: "The archive door opens.",
      usage: { input_tokens: 20, output_tokens: 6 },
    });
    const client = new OpenAIModelClient({ create }, "test-model");

    const result = await client.complete({
      instructions: "Run the world.",
      messages: [{ role: "user", content: "Open the door." }],
      responseFormat: {
        type: "json_schema",
        name: "world_turn",
        description: "A world turn decision.",
        schema: {
          type: "object",
          properties: { narration: { type: "string" } },
          required: ["narration"],
          additionalProperties: false,
        },
        strict: true,
      },
    });

    expect(create).toHaveBeenCalledWith({
      model: "test-model",
      instructions: "Run the world.",
      input: [{ role: "user", content: "Open the door." }],
      reasoning: { effort: "low" },
      max_output_tokens: 2_500,
      text: {
        verbosity: "low",
        format: {
          type: "json_schema",
          name: "world_turn",
          description: "A world turn decision.",
          schema: {
            type: "object",
            properties: { narration: { type: "string" } },
            required: ["narration"],
            additionalProperties: false,
          },
          strict: true,
        },
      },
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

  it("adds latency controls when no response format is provided", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "resp_123",
      status: "completed",
      output_text: "The archive door opens.",
    });
    const client = new OpenAIModelClient({ create }, "test-model");

    await client.complete({
      instructions: "Run the world.",
      messages: [{ role: "user", content: "Open the door." }],
    });

    expect(create).toHaveBeenCalledWith({
      model: "test-model",
      instructions: "Run the world.",
      input: [{ role: "user", content: "Open the door." }],
      reasoning: { effort: "low" },
      max_output_tokens: 2_500,
      text: { verbosity: "low" },
    });
  });

  it("rejects output from a non-completed response", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "resp_123",
      status: "incomplete",
      output_text: "Partial output.",
    });
    const client = new OpenAIModelClient({ create }, "test-model");

    await expect(
      client.complete({ instructions: "Run the world.", messages: [] }),
    ).rejects.toThrow("OpenAI response did not complete");
  });

  it("requires both environment variables", () => {
    expect(() => OpenAIModelClient.fromEnv({})).toThrow(
      "OPENAI_API_KEY is required",
    );
    expect(() =>
      OpenAIModelClient.fromEnv({ OPENAI_API_KEY: "test" }),
    ).toThrow("WORLD_ENGINE_MODEL is required");
  });

  it("bounds the OpenAI transport timeout and disables SDK retries", () => {
    const client = OpenAIModelClient.fromEnv({
      OPENAI_API_KEY: "test-key",
      WORLD_ENGINE_MODEL: "test-model",
    });
    const gateway = client as unknown as {
      gateway: { _client: { timeout: number; maxRetries: number } };
    };

    expect(gateway.gateway._client.timeout).toBe(14_000);
    expect(gateway.gateway._client.maxRetries).toBe(0);
  });
});
