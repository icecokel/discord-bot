jest.mock("../src/core/admin-middleware", () => ({
  registerAdminCommand: jest.fn(),
}));

const {
  handleProcess,
  handleDeployStatus,
  resolveAllowedDiskPaths,
  redactEnvSummary,
} = require("../src/features/admin/commands/admin-server");

describe("admin server command", () => {
  const originalDiskPaths = process.env.ADMIN_DISK_PATHS;
  const originalSecretEnv = {
    ADMIN_ID: process.env.ADMIN_ID,
    DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    CLAUDE_MODEL: process.env.CLAUDE_MODEL,
    PROCESS_MANAGER: process.env.PROCESS_MANAGER,
  };

  afterEach(() => {
    process.env.ADMIN_DISK_PATHS = originalDiskPaths;
    for (const [key, value] of Object.entries(originalSecretEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  test("uses only the configured disk allowlist", () => {
    process.env.ADMIN_DISK_PATHS = "/tmp,/definitely-not-existing-discord-bot-path";

    const paths = resolveAllowedDiskPaths();

    expect(paths).toEqual(["/tmp"]);
  });

  test("redacts secret environment values from status output", () => {
    process.env.ADMIN_ID = "123456789";
    process.env.DISCORD_BOT_TOKEN = "secret-token";
    process.env.ANTHROPIC_API_KEY = "secret-anthropic-key";
    process.env.CLAUDE_MODEL = "claude-sonnet-5-5";

    const summary = redactEnvSummary();

    expect(summary).toContain("ANTHROPIC_API_KEY_SET=true");
    expect(summary).toContain("CLAUDE_MODEL=claude-sonnet-5-5");
    expect(summary).not.toContain("secret-anthropic-key");
    expect(summary).toContain("ADMIN_ID_SET=true");
    expect(summary).toContain("DISCORD_TOKEN_SET=true");
    expect(summary).not.toContain("123456789");
    expect(summary).not.toContain("secret-token");
  });

  test("reports the running systemd process", async () => {
    process.env.PROCESS_MANAGER = "systemd";
    const message = { reply: jest.fn().mockResolvedValue(undefined) };

    await handleProcess(message);

    const fields = message.reply.mock.calls[0][0].embeds[0].toJSON().fields;
    expect(fields).toEqual([
      expect.objectContaining({
        name: "discord-bot",
        value: expect.stringMatching(new RegExp(`running\\nmanager=systemd\\npid=${process.pid}\\n`)),
      }),
    ]);
  });

  test("identifies the systemd unit in deployment status", async () => {
    process.env.PROCESS_MANAGER = "systemd";
    const message = { reply: jest.fn().mockResolvedValue(undefined) };

    await handleDeployStatus(message);

    const fields = message.reply.mock.calls[0][0].embeds[0].toJSON().fields;
    expect(fields).toContainEqual({
      name: "프로세스 관리자",
      value: "systemd=discord-bot.service",
    });
  });
});
