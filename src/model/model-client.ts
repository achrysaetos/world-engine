export type ModelMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ModelRequest = {
  instructions: string;
  messages: ModelMessage[];
};

export type ModelMetadata = {
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  responseId?: string;
};

export type ModelResponse = {
  text: string;
  metadata: ModelMetadata;
};

export interface ModelClient {
  complete(request: ModelRequest): Promise<ModelResponse>;
}
