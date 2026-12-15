import { ClaudeProvider } from "./providers/claude-provider";

/** Every AI call in the bot goes through this Claude client. */
export const aiService = new ClaudeProvider();
