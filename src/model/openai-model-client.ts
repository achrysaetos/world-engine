import OpenAI from "openai";
import type {
  ModelClient,
  ModelMessage,
  ModelRequest,
  ModelResponse,
} from "./model-client.js";

type ResponsesResult = {
  id: string;
  output_text: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
};

export type ResponsesGateway = {
  create(input: {
    model: string;
    instructions: string;
    input: ModelMessage[];
  }): Promise<ResponsesResult>;
};

export class OpenAIModelClient implements ModelClient {
  constructor(
    private readonly gateway: ResponsesGateway,
    private readonly model: string,
  ) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env): OpenAIModelClient {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required");
    }

    const model = env.WORLD_ENGINE_MODEL;
    if (!model) {
      throw new Error("WORLD_ENGINE_MODEL is required");
    }

    const client = new OpenAI({ apiKey });
    return new OpenAIModelClient(
      client.responses as unknown as ResponsesGateway,
      model,
    );
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    const startedAt = performance.now();
    const response = await this.gateway.create({
      model: this.model,
      instructions: request.instructions,
      input: request.messages,
    });
    const text = response.output_text.trim();

    if (!text) {
      throw new Error("OpenAI returned an empty response");
    }

    return {
      text,
      metadata: {
        provider: "openai",
        model: this.model,
        latencyMs: Math.round(performance.now() - startedAt),
        ...(response.usage
          ? {
              inputTokens: response.usage.input_tokens,
              outputTokens: response.usage.output_tokens,
            }
          : {}),
        responseId: response.id,
      },
    };
  }
}
