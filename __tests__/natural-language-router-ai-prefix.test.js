jest.mock("../src/core/ai", () => ({
  aiService: {
    generateText: jest.fn(),
    generateTextWithProvider: jest.fn(),
    generateTextWithProviderOnly: jest.fn(),
    getProviderStatus: jest.fn(),
  },
}));

const {
  handleNaturalLanguageMessage,
} = require("../src/core/natural-language-router");
const { aiService } = require("../src/core/ai");
const {
  clearAllAdminConversationContexts,
} = require("../src/core/admin-conversation-context-store");

const createAttachment = ({
  id = "attachment-id",
  name = "image.png",
  contentType = "image/png",
  size = 128,
  url = "https://cdn.discordapp.com/attachments/image.png",
} = {}) => ({
  id,
  name,
  contentType,
  size,
  url,
});

const createMessage = ({
  content = "관리자 질문",
  userId = "owner-id",
  channelType = 1,
  attachments = [],
} = {}) => {
  const edit = jest.fn();
  const deleteMessage = jest.fn();

  return {
    content,
    author: {
      id: userId,
      tag: `${userId}#0001`,
    },
    channel: {
      id: "channel-id",
      type: channelType,
      send: jest.fn(),
    },
    attachments: new Map(
      attachments.map((attachment) => [attachment.id, attachment]),
    ),
    reply: jest.fn().mockResolvedValue({
      delete: deleteMessage,
      edit,
    }),
    edit,
  };
};

describe("natural language router admin answer", () => {
  const originalAdminId = process.env.ADMIN_ID;

  beforeEach(() => {
    jest.clearAllMocks();
    clearAllAdminConversationContexts();
    process.env.ADMIN_ID = "owner-id";
    aiService.getProviderStatus.mockReturnValue({ providerName: "claude" });
  });

  afterAll(() => {
    process.env.ADMIN_ID = originalAdminId;
  });

  test("uses Claude labels and passes recent context without promising execution tools", async () => {
    aiService.generateTextWithProvider.mockResolvedValue({
      providerName: "claude", text: "Claude 답변", usedFallback: false,
    });
    const message = createMessage({ content: "서버 상태 확인해줘" });
    await handleNaturalLanguageMessage(message);
    await handleNaturalLanguageMessage(createMessage({ content: "이전 질문 기억해?" }));
    expect(message.edit).toHaveBeenCalledWith("[Claude] Claude 답변");
    const [prompt, options] = aiService.generateTextWithProvider.mock.calls[1];
    expect(prompt).toContain("관리자 최근 대화");
    expect(prompt).toMatch(/\] 관리자: 서버 상태 확인해줘/);
    expect(prompt).toContain("Claude: Claude 답변");
    expect(prompt).toContain("현재 관리자 메시지");
    expect(options.systemInstruction).toContain("접근 도구는 제공되지 않는다");
    expect(options.systemInstruction).toContain("실행했다고 말하지 않는다");
  });

  test("passes supported images to Claude and explicitly excludes unsupported attachments", async () => {
    aiService.generateTextWithProvider.mockResolvedValue({
      providerName: "claude", text: "이미지 답변", usedFallback: false,
    });
    const fetchSpy = jest.spyOn(global, "fetch");
    const attachments = [
      createAttachment({ id: "svg", name: "image.svg", contentType: "image/svg+xml" }),
      createAttachment({ id: "big", size: 9 * 1024 * 1024, url: "https://cdn.discordapp.com/big.png" }),
      ...Array.from({ length: 5 }, (_, i) => createAttachment({ id: `${i}`, url: `https://cdn.discordapp.com/${i}.png` })),
    ];
    try {
      await handleNaturalLanguageMessage(createMessage({ content: "첨부 봐줘", attachments }));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { fetchSpy.mockRestore(); }
    const [prompt, options] = aiService.generateTextWithProvider.mock.calls[0];
    expect(options.imageUrls).toEqual(Array.from({ length: 4 }, (_, i) => `https://cdn.discordapp.com/${i}.png`));
    expect(prompt).toContain("claude_image_status: included");
    expect(prompt).toContain("do not claim to see this attachment");
    expect(prompt).not.toContain("local_file:");
  });

  test("limits Claude image size with room for API encoding overhead", () => {
    const { getDiscordImageUrls } = require("../src/core/discord-message-context");
    expect(getDiscordImageUrls(createMessage({ attachments: [
      createAttachment({ id: "limit", size: 7_000_000, url: "https://cdn.discordapp.com/limit.png" }),
      createAttachment({ id: "over", size: 7_000_001, url: "https://cdn.discordapp.com/over.png" }),
    ] }))).toEqual(["https://cdn.discordapp.com/limit.png"]);
  });

  test("shows progress messages and prefixes Claude answers", async () => {
    aiService.generateTextWithProvider.mockResolvedValue({
      providerName: "claude", text: "답변입니다.", usedFallback: false,
    });
    const message = createMessage({ content: "질문이 있어" });

    const handled = await handleNaturalLanguageMessage(message);

    expect(handled).toBe(true);
    const waitMessage = await message.reply.mock.results[0].value;
    expect(message.reply).toHaveBeenCalledWith("필요한 정보를 찾고 있습니다...");
    expect(waitMessage.edit).toHaveBeenNthCalledWith(1, "필요한 정보를 찾고 있습니다...");
    expect(waitMessage.edit).toHaveBeenCalledWith("답변을 정리하고 있습니다...");
    expect(waitMessage.edit).toHaveBeenCalledWith("[Claude] 답변입니다.");
  });

  test("ignores non-admin natural language messages", async () => {
    const message = createMessage({ content: "일반 사용자 질문", userId: "other-id" });

    const handled = await handleNaturalLanguageMessage(message);

    expect(handled).toBe(false);
    expect(message.reply).not.toHaveBeenCalled();
    expect(aiService.generateTextWithProvider).not.toHaveBeenCalled();
  });

  test("sends a follow-up message when the answer takes longer than a minute", async () => {
    jest.useFakeTimers();

    let resolveAnswer;
    aiService.generateTextWithProvider.mockImplementation(
      () => new Promise((resolve) => { resolveAnswer = resolve; }),
    );
    const message = createMessage({ content: "시간이 걸리는 질문" });

    const handling = handleNaturalLanguageMessage(message);
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }

    const waitMessage = await message.reply.mock.results[0].value;
    jest.advanceTimersByTime(60000);
    await handling;

    expect(waitMessage.edit).toHaveBeenCalledWith(
      "요청 확인했습니다. 작업이 길어지고 있어 완료되면 따로 보고드리겠습니다.",
    );
    expect(message.channel.send).not.toHaveBeenCalled();

    resolveAnswer({ providerName: "claude", text: "늦은 답변입니다.", usedFallback: false });
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }

    expect(message.channel.send).toHaveBeenCalledWith("[Claude] 늦은 답변입니다.");
    jest.useRealTimers();
  });
});
