import { createHash } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { EmbedBuilder, Message } from "discord.js";
import { registerAdminCommand } from "../../../core/admin-middleware";

const execFile = promisify(execFileCallback);
const COMMAND_TIMEOUT_MS = 5000;
const MAX_FIELD_VALUE_LENGTH = 1000;
const APP_NAME = "discord-bot";

const truncate = (value: string, maxLength = MAX_FIELD_VALUE_LENGTH): string => {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 3)}...`;
};

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(unitIndex === 0 ? 0 : 1)}${units[unitIndex]}`;
};

const formatDuration = (milliseconds: number): string => {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "unknown";
  const totalSeconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(" ");
};

const getDefaultDiskPaths = (): string[] => {
  return [process.cwd(), os.homedir(), "/"];
};

export const resolveAllowedDiskPaths = (): string[] => {
  const configured = process.env.ADMIN_DISK_PATHS?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const candidates = configured && configured.length > 0
    ? configured
    : getDefaultDiskPaths();
  const uniquePaths = new Set<string>();

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (existsSync(resolved)) {
      uniquePaths.add(resolved);
    }
  }

  return Array.from(uniquePaths);
};

export const redactEnvSummary = (): string => {
  return [
    `CLAUDE_MODEL=${process.env.CLAUDE_MODEL || "claude-sonnet-5-5"}`,
    `ANTHROPIC_API_KEY_SET=${Boolean(process.env.ANTHROPIC_API_KEY?.trim())}`,
    `ADMIN_ID_SET=${Boolean(process.env.ADMIN_ID)}`,
    `DISCORD_TOKEN_SET=${Boolean(process.env.DISCORD_BOT_TOKEN)}`,
  ].join("\n");
};

export const formatAppStatus = (): string => {
  return [
    `${APP_NAME}: running`,
    `manager=${process.env.PROCESS_MANAGER || "none"}`,
    `pid=${process.pid}`,
    `uptime=${formatDuration(process.uptime() * 1000)}`,
    `memory=${formatBytes(process.memoryUsage().rss)}`,
  ].join("\n");
};

const createBaseEmbed = (title: string): EmbedBuilder => {
  return new EmbedBuilder()
    .setColor(0x2b90d9)
    .setTitle(title)
    .setTimestamp()
    .setFooter({ text: "Admin Server Console" });
};

const getPackageVersion = (): string => {
  try {
    const packageJsonPath = path.resolve(process.cwd(), "package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      version?: string;
    };
    return packageJson.version || "unknown";
  } catch {
    return "unknown";
  }
};

const hashFile = (filePath: string): string | null => {
  try {
    if (!existsSync(filePath)) return null;
    return createHash("sha256")
      .update(readFileSync(filePath))
      .digest("hex");
  } catch {
    return null;
  }
};

const parseDfOutput = (stdout: string, diskPath: string): string => {
  const lines = stdout.trim().split("\n").filter(Boolean);
  const row = lines[lines.length - 1];
  if (!row) return `${diskPath}: df 결과 없음`;

  const columns = row.trim().split(/\s+/);
  if (columns.length < 5) return `${diskPath}: ${row}`;

  const [filesystem, size, used, available, usePercent] = columns;
  const mountedOn = columns.slice(5).join(" ") || diskPath;

  return [
    `path=${diskPath}`,
    `fs=${filesystem}`,
    `size=${size}, used=${used}, avail=${available}, use=${usePercent}`,
    `mount=${mountedOn}`,
  ].join("\n");
};

const handleServerStatus = async (message: Message) => {
  const memory = process.memoryUsage();
  const embed = createBaseEmbed("서버 상태")
    .addFields(
      {
        name: "런타임",
        value: [
          `node=${process.version}`,
          `platform=${process.platform}/${process.arch}`,
          `pid=${process.pid}`,
          `process_uptime=${formatDuration(process.uptime() * 1000)}`,
          `system_uptime=${formatDuration(os.uptime() * 1000)}`,
        ].join("\n"),
      },
      {
        name: "메모리",
        value: [
          `rss=${formatBytes(memory.rss)}`,
          `heap=${formatBytes(memory.heapUsed)} / ${formatBytes(memory.heapTotal)}`,
          `system_free=${formatBytes(os.freemem())} / ${formatBytes(os.totalmem())}`,
        ].join("\n"),
      },
      {
        name: "환경",
        value: redactEnvSummary(),
      },
    );

  await message.reply({ embeds: [embed] });
};

const handleDisk = async (message: Message) => {
  const diskPaths = resolveAllowedDiskPaths();
  const embed = createBaseEmbed("디스크 상태");

  if (diskPaths.length === 0) {
    embed.setDescription("조회 가능한 디스크 경로가 없습니다.");
    await message.reply({ embeds: [embed] });
    return;
  }

  for (const diskPath of diskPaths.slice(0, 5)) {
    try {
      const { stdout } = await execFile("df", ["-h", diskPath], {
        timeout: COMMAND_TIMEOUT_MS,
        maxBuffer: 100_000,
      });
      embed.addFields({
        name: diskPath,
        value: truncate(parseDfOutput(stdout, diskPath)),
      });
    } catch (error: any) {
      embed.addFields({
        name: diskPath,
        value: truncate(`조회 실패: ${error?.message || "unknown error"}`),
      });
    }
  }

  await message.reply({ embeds: [embed] });
};

const handleProcess = async (message: Message) => {
  const embed = createBaseEmbed("프로세스 상태")
    .addFields({ name: APP_NAME, value: formatAppStatus() });
  await message.reply({ embeds: [embed] });
};

const handleDeployStatus = async (message: Message) => {
  const bundlePath = path.resolve(process.cwd(), "dist", "index.js");
  const bundleHash = hashFile(bundlePath);
  const embed = createBaseEmbed("배포 상태")
    .addFields(
      {
        name: "애플리케이션",
        value: [
          `cwd=${process.cwd()}`,
          `package_version=${getPackageVersion()}`,
          `main=${bundlePath}`,
          `bundle_sha256=${bundleHash || "missing"}`,
        ].join("\n"),
      },
      {
        name: "프로세스 관리자",
        value: process.env.PROCESS_MANAGER === "systemd"
          ? "systemd=discord-bot.service"
          : "없음(로컬 실행)",
      },
    );

  await message.reply({ embeds: [embed] });
};

registerAdminCommand("서버상태", handleServerStatus, "서버 런타임 상태 확인");
registerAdminCommand("디스크", handleDisk, "허용된 디스크 사용량 확인");
registerAdminCommand("프로세스", handleProcess, "discord-bot 프로세스 상태 확인");
registerAdminCommand("배포상태", handleDeployStatus, "배포 번들 상태 확인");

export {
  handleDeployStatus,
  handleDisk,
  handleProcess,
  handleServerStatus,
};
