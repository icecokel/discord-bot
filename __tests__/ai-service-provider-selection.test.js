const mockClaudeGenerateText = jest.fn();
const mockClaudeProvider = jest.fn();

jest.mock("../src/core/ai/providers/claude-provider", () => ({
  ClaudeProvider: mockClaudeProvider,
}));

const loadAiService = () => require("../src/core/ai/ai-service").default;

describe("AIService (Claude only)", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    jest.resetAllMocks();
    mockClaudeProvider.mockImplementation(() => ({ generateText: mockClaudeGenerateText }));
    process.env = { ...originalEnv };
    delete process.env.AI_PROVIDER;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("answers with Claude", async () => {
    mockClaudeGenerateText.mockResolvedValueOnce("claude response");
    const service = new (loadAiService())();

    await expect(service.generateText("prompt", { model: "m" })).resolves.toBe("claude response");
    expect(service.getProviderStatus()).toEqual({ providerName: "claude" });
    expect(mockClaudeGenerateText).toHaveBeenCalledWith("prompt", { model: "m" });
  });

  test.each(["codex", "hermes", "anything"])("ignores a leftover AI_PROVIDER=%s (only Claude exists)", async (value) => {
    process.env.AI_PROVIDER = value;
    mockClaudeGenerateText.mockResolvedValueOnce("claude response");
    const service = new (loadAiService())();

    expect(service.getProviderStatus()).toEqual({ providerName: "claude" });
    await expect(service.generateTextWithProvider("prompt")).resolves.toEqual({
      providerName: "claude", text: "claude response", usedFallback: false,
    });
  });

  test("one-off calls go to Claude with the given options", async () => {
    mockClaudeGenerateText.mockResolvedValueOnce("{\"ok\":true}");
    const service = new (loadAiService())();
    const options = { responseMimeType: "application/json" };

    await expect(service.generateTextWithProviderOnly("claude", "prompt", options)).resolves.toEqual({
      providerName: "claude", text: "{\"ok\":true}", usedFallback: false,
    });
    expect(mockClaudeGenerateText).toHaveBeenCalledWith("prompt", options);
  });

  test("propagates Claude failures without switching providers", async () => {
    mockClaudeGenerateText.mockRejectedValueOnce(new Error("Claude 응답 시간이 초과되었습니다."));
    const service = new (loadAiService())();

    await expect(service.generateText("prompt")).rejects.toThrow("시간이 초과");
    expect(mockClaudeProvider).toHaveBeenCalledTimes(1);
  });
});
