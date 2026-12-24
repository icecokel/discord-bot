import { Message } from "discord.js";
import { registerAdminCommand } from "../../../core/admin-middleware";
import { aiService } from "../../../core/ai";
import { sendLongMessage } from "../../../utils/long-message";

/**
 * 관리자 전용 AI 채팅 명령어
 * 사용법: /질문 <질문>
 */
const aiHandler = async (message: Message, args: string[]) => {
  if (args.length === 0) {
    return message.reply("💡 사용법: `/질문 <질문>` 형태로 입력해주세요.");
  }

  const question = args.join(" ");

  // 대기 메시지
  const waitMsg = await message.reply("💬 답변을 생성하고 있습니다...");

  try {
    const response = await aiService.generateText(question);

    await sendLongMessage(message, response, waitMsg);
  } catch (error) {
    console.error("[Admin AI] Error:", error);
    await waitMsg.edit("❌ 답변 생성 중 오류가 발생했습니다.");
  }
};

// 명령어 등록
registerAdminCommand("질문", aiHandler, "AI 채팅");
