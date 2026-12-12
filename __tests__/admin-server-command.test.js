jest.mock("../src/core/admin-middleware", () => ({
  registerAdminCommand: jest.fn(),
}));

const { registerAdminCommand } = require("../src/core/admin-middleware");
const {
  formatPm2AppStatus,
  formatManagedAppStatus,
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
    AI_PROVIDER: process.env.AI_PROVIDER,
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

  test("registers safe admin server inspection commands", () => {
    const names = registerAdminCommand.mock.calls.map((call) => call[0]);

    expect(names).toEqual(
      expect.arrayContaining(["서버상태", "디스크", "프로세스", "배포상태"]),
    );
  });

  test("uses only configured disk allowlist and ignores user supplied paths", () => {
    process.env.ADMIN_DISK_PATHS = "/tmp,/definitely-not-existing-discord-bot-path";

    const paths = resolveAllowedDiskPaths(["../../etc", "/"]);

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
    expect(summary).not.toMatch(/CODEX/);
    expect(summary).toContain("ADMIN_ID_SET=true");
    expect(summary).toContain("DISCORD_TOKEN_SET=true");
    expect(summary).not.toContain("123456789");
    expect(summary).not.toContain("secret-token");
  });

  test("formats only the discord-bot PM2 process", () => {
    const result = formatPm2AppStatus([
      { name: "other-app", pm2_env: { status: "online" } },
      {
        name: "discord-bot",
        pid: 1234,
        monit: { memory: 57 * 1024 * 1024, cpu: 1.2 },
        pm2_env: {
          status: "online",
          restart_time: 2,
          pm_uptime: Date.now() - 60_000,
        },
      },
    ]);

    expect(result).toContain("discord-bot");
    expect(result).toContain("online");
    expect(result).toContain("pid=1234");
    expect(result).toContain("restart=2");
    expect(result).not.toContain("other-app");
  });

  test.each(["launchd", "systemd"])("reports the live process managed by %s", (manager) => {
    const result = formatManagedAppStatus(manager);

    expect(result).toContain("discord-bot: running");
    expect(result).toContain(`manager=${manager}`);
    expect(result).toContain(`pid=${process.pid}`);
  });

  test("uses the running systemd process without querying PM2", async () => {
    process.env.PROCESS_MANAGER = "systemd";
    const message = { reply: jest.fn().mockResolvedValue(undefined) };

    await handleProcess(message);

    const fields = message.reply.mock.calls[0][0].embeds[0].toJSON().fields;
    expect(fields).toEqual([
      expect.objectContaining({
        name: "discord-bot",
        value: expect.stringContaining("manager=systemd"),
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
