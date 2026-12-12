const { handleCommand } = require("../src/core/command-handler");

const createMessage = (content = "!클로드") => ({
  content,
  author: {
    id: "owner-id",
    tag: "owner#0001",
  },
  reply: jest.fn(),
});

describe("command handler", () => {
  test("returns false when message has no prefix", async () => {
    const commands = new Map();
    const handled = await handleCommand(createMessage("서울 날씨 알려줘"), commands);

    expect(handled).toBe(false);
  });

  test("returns true and executes matched prefix command", async () => {
    const execute = jest.fn();
    const commands = new Map([
      [
        "클로드",
        {
          name: "클로드",
          keywords: ["클로드", "claude"],
          execute,
        },
      ],
    ]);

    const handled = await handleCommand(createMessage("!클로드"), commands);

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(expect.any(Object), []);
  });

  test("propagates a failed error reply to the client error boundary", async () => {
    const executionError = new Error("command failed");
    const replyError = new Error("reply failed");
    const message = createMessage("!클로드");
    message.reply.mockRejectedValue(replyError);
    const commands = new Map([
      [
        "클로드",
        {
          name: "클로드",
          keywords: ["클로드"],
          execute: jest.fn().mockRejectedValue(executionError),
        },
      ],
    ]);
    const consoleError = jest.spyOn(console, "error").mockImplementation();

    await expect(handleCommand(message, commands)).rejects.toBe(replyError);

    consoleError.mockRestore();
  });

  test("registers only admin AI prefix commands", () => {
    const { commands } = require("../src/core/registry");
    const names = commands.map((command) => command.name);
    const keywords = commands.flatMap((command) => command.keywords || []);

    expect(names).toEqual(["클로드"]);
    expect(keywords).toEqual(["클로드", "claude"]);
  });

  test("does not register removed public commands", () => {
    const { commands } = require("../src/core/registry");
    const names = commands.map((command) => command.name);
    const keywords = commands.flatMap((command) => command.keywords || []);

    expect(names).not.toContain("날씨");
    expect(names).not.toContain("주간날씨");
    expect(names).not.toContain("운세");
    expect(names).not.toContain("긱뉴스");
    expect(names).not.toContain("게임");
    expect(names).not.toContain("내정보");
    expect(names).not.toContain("핑");
    expect(keywords).not.toContain("핑");
  });

  test("does not register help command", () => {
    const { commands } = require("../src/core/registry");
    const names = commands.map((command) => command.name);
    const keywords = commands.flatMap((command) => command.keywords || []);

    expect(names).not.toContain("도움말");
    expect(keywords).not.toContain("도움말");
    expect(keywords).not.toContain("명령어");
    expect(keywords).not.toContain("사용법");
  });
});
