export interface GenerationOptions {
  systemInstruction?: string;
  responseMimeType?: "application/json";
  responseJsonSchema?: Record<string, unknown>;
}
