/** A client-side tool the model may call while answering. */
export interface AiTool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  /** Returns the text handed back to the model. Throwing reports the error message to the model. */
  run(input: Record<string, unknown>): Promise<string>;
}

/** A group of related tools plus the system-prompt guidance on when and how to use them. */
export interface AiToolset {
  name: string;
  guidance: string;
  tools: AiTool[];
}

export interface GenerationOptions {
  systemInstruction?: string;
  imageUrls?: string[];
  tools?: AiTool[];
  model?: string;
  responseMimeType?: "application/json";
  responseJsonSchema?: Record<string, unknown>;
  config?: { maxOutputTokens?: number };
}
