import "dotenv/config";
import { Client, GatewayIntentBits, Partials, Message } from "discord.js";
import { initializeSchedulers } from "./core/scheduler";
import { notifyServerReady } from "./core/server-ready-notifier";
import { handleAdminCommand } from "./core/admin-middleware";

// 관리자 명령어 모듈 로드 (자동 등록)
import "./features/admin/commands/admin-schedule";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

client.on("error", (error) => {
  console.error("[Discord] Client error:", error);
});

client.once("clientReady", async () => {
  console.log(`Logged in as ${client.user?.tag}!`);

  initializeSchedulers(client);
  await notifyServerReady(client);
});

client.on("messageCreate", async (message: Message) => {
  if (message.author.bot) return;
  await handleAdminCommand(message);
});

const token = process.env.DISCORD_BOT_TOKEN;

if (!token) {
  console.error("Error: DISCORD_BOT_TOKEN is missing in .env file.");
  process.exit(1);
}

client.login(token);
