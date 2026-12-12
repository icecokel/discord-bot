import { ClaudeProvider } from "./providers/claude-provider";
import { IGenerationOptions } from "./providers/base-provider";

// Claude is the only AI provider. Codex and Hermes were removed (2026-12); a leftover
// AI_PROVIDER value of any kind is ignored.
export type ProviderName = "claude";

export interface GeneratedTextResult {
  providerName: ProviderName;
  text: string;
  usedFallback: boolean;
}

/** Central entry point for every AI call in the bot. */
class AIService {
  private readonly provider = new ClaudeProvider();

  getProviderStatus(): { providerName: ProviderName } {
    return { providerName: "claude" };
  }

  /** Kept for `!클로드 켜기`; Claude is always on. */
  setPrimaryProvider(_providerName: ProviderName): void {}

  async generateText(prompt: string, options: IGenerationOptions = {}): Promise<string> {
    return this.provider.generateText(prompt, options);
  }

  async generateTextWithProvider(
    prompt: string,
    options: IGenerationOptions = {},
  ): Promise<GeneratedTextResult> {
    return {
      providerName: "claude",
      text: await this.provider.generateText(prompt, options),
      usedFallback: false,
    };
  }

  /** One-off calls (translation, classification, summaries). */
  async generateTextWithProviderOnly(
    _providerName: ProviderName,
    prompt: string,
    options: IGenerationOptions = {},
  ): Promise<GeneratedTextResult> {
    return this.generateTextWithProvider(prompt, options);
  }
}

export default AIService;
