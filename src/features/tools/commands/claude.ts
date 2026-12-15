import { Message } from "discord.js";
import { clearAdminConversationContext } from "../../../core/admin-conversation-context-store";

const ADMIN_ONLY_MESSAGE = "⛔ 관리자 권한이 없습니다.";

const isAdmin = (message: Message): boolean => {
  return Boolean(
    process.env.ADMIN_ID && message.author.id === process.env.ADMIN_ID,
  );
};

const getAction = (
  args: string[],
): "status" | "clear" | "help" => {
  const action = args[0]?.trim().toLowerCase();

  if (!action || ["상태", "status", "확인"].includes(action)) return "status";
  if (["초기화", "리셋", "reset", "clear"].includes(action)) return "clear";

  return "help";
};

export default {
  name: "클로드",
  keywords: ["클로드", "claude"],
  description: "관리자 전용 Claude AI 공급자 상태 확인 및 초기화",
  async execute(message: Message, args: string[]) {
    if (!isAdmin(message)) {
      await message.reply(ADMIN_ONLY_MESSAGE);
      return;
    }

    const action = getAction(args);

    if (action === "status") {
      await message.reply("현재 AI 공급자: claude");
      return;
    }

    if (action === "clear") {
      clearAdminConversationContext(message.author.id, message.channel.id);
      await message.reply(
        "✅ 현재 채널의 Claude 관리자 대화 기억을 초기화했습니다.",
      );
      return;
    }

    await message.reply(
      "사용법: `!클로드 상태`, `!클로드 초기화`",
    );
  },
};
