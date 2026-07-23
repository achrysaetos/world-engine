import type {
  ModelClient,
  ModelRequest,
  ModelResponse,
} from "./model-client.js";

export class ScriptedModelClient implements ModelClient {
  private readonly responses: string[];

  constructor(responses: string[]) {
    this.responses = [...responses];
  }

  async complete(_request: ModelRequest): Promise<ModelResponse> {
    const text = this.responses.shift();
    if (text === undefined) {
      throw new Error("No scripted model response remains");
    }

    return {
      text,
      metadata: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    };
  }
}
