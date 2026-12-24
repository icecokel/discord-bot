import { ChannelType, Message } from "discord.js";
import { aiService } from "./ai";
import {
  appendAdminConversationTurn,
  buildAdminConversationPrompt,
} from "./admin-conversation-context-store";
import { buildDiscordMessageContext, getDiscordImageUrls, hasDiscordAttachments } from "./discord-message-context";
import { getAdminAiToolsets } from "./ai/admin-ai-tools";
import { sendLongMessage } from "../utils/long-message";
import type { AiTool } from "./ai/ai-types";

const FINDING_INFO_MESSAGE = "필요한 정보를 찾고 있습니다...";
const ORGANIZING_ANSWER_MESSAGE = "답변을 정리하고 있습니다...";
const BACKGROUND_NOTICE_MESSAGE =
  "요청 확인했습니다. 작업이 길어지고 있어 완료되면 따로 보고드리겠습니다.";
const BACKGROUND_NOTICE_MS = 60_000;

type ProgressMessage = Pick<Message, "delete" | "edit">;

const isAdminDmMessage = (message: Message): boolean => {
  return Boolean(
    process.env.ADMIN_ID &&
      message.author.id === process.env.ADMIN_ID &&
      message.channel.type === ChannelType.DM,
  );
};

const editProgressMessage = async (
  progressMessage: Pick<Message, "edit"> | undefined,
  text: string,
): Promise<void> => {
  if (!progressMessage) return;

  try {
    await progressMessage.edit(text);
  } catch {
    // 중간 상태 메시지 수정 실패는 최종 응답 생성을 막지 않는다.
  }
};

const ANSWER_PREFIX = "[Claude] ";
const ASSISTANT_LABEL = "Claude";

const CLAUDE_ADMIN_SYSTEM_PROMPT = `너는 디스코드 봇 관리자 DM에서 동작하는 한국어 AI 비서다.
제공된 메시지, 최근 대화, 첨부 이미지를 바탕으로 정확하고 간결하게 답변한다.
웹 검색, 브라우저, 터미널, 서버 및 로컬 파일 접근 도구는 제공되지 않는다.
실제로 하지 않은 조사나 작업을 실행했다고 말하지 않는다. 제공된 도구로 할 수 없는 확인이나 실행이 필요하면 관리자에게 필요한 자료나 실행 방법을 안내한다.
민감정보 값은 출력하지 말고 설정 여부나 키 이름 정도로만 설명한다.
최종 Discord 응답 전송은 디스코드 봇이 담당한다.`;

const formatKstNow = (): string =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());

const CLAUDE_TOOLS_PREAMBLE = `아래 도구를 쓸 수 있다.
도구 결과로 확인할 수 있는 질문은 추측하지 말고 도구로 확인한 뒤 답한다. 관련 없는 질문에는 도구를 쓰지 않는다.
도구 결과의 시각이 UTC이면 KST로 바꿔 말한다.`;

// Claude is the core of the bot: every data source it can consult is registered as a toolset.
export const buildClaudeAdminOptions = (): { systemInstruction: string; tools?: AiTool[] } => {
  const toolsets = getAdminAiToolsets();
  const toolInstructions = toolsets.length
    ? [CLAUDE_TOOLS_PREAMBLE, ...toolsets.map((toolset) => `[${toolset.name}]\n${toolset.guidance}`)]
    : [];
  return {
    systemInstruction: [
      CLAUDE_ADMIN_SYSTEM_PROMPT,
      ...toolInstructions,
      `현재 시각(KST): ${formatKstNow()}`,
    ].join("\n\n"),
    ...(toolsets.length ? { tools: toolsets.flatMap((toolset) => toolset.tools) } : {}),
  };
};

const answerWithAdminAi = async (
  message: Message,
  progressMessage?: ProgressMessage,
): Promise<boolean> => {
  const waitMessage =
    progressMessage || await message.reply(FINDING_INFO_MESSAGE);
  await editProgressMessage(waitMessage, FINDING_INFO_MESSAGE);

  const userMessage = message.content.trim() || "첨부 이미지를 확인해줘";
  const basePrompt = buildAdminConversationPrompt(
    message.author.id,
    message.channel.id,
    userMessage,
    ASSISTANT_LABEL,
  );
  const prompt = hasDiscordAttachments(message)
    ? `${basePrompt}\n\n${await buildDiscordMessageContext(message)}`
    : basePrompt;

  const answerPromise = (async (): Promise<string> => {
    const answer = await aiService.generateText(prompt, {
      imageUrls: getDiscordImageUrls(message),
      ...buildClaudeAdminOptions(),
    });

    appendAdminConversationTurn(message.author.id, message.channel.id, {
      user: userMessage,
      assistant: answer,
    });
    return `${ANSWER_PREFIX}${answer}`;
  })();

  let backgroundNoticeTimer: NodeJS.Timeout | undefined;
  const backgroundNoticePromise = new Promise<"background">((resolve) => {
    backgroundNoticeTimer = setTimeout(
      () => resolve("background"),
      BACKGROUND_NOTICE_MS,
    );
  });

  const answerOutcome = answerPromise
    .then((text) => ({ kind: "answer" as const, text }))
    .catch((error) => ({ kind: "error" as const, error }));

  const firstOutcome = await Promise.race([
    answerOutcome,
    backgroundNoticePromise.then((kind) => ({ kind })),
  ]);

  if (firstOutcome.kind === "background") {
    await editProgressMessage(waitMessage, BACKGROUND_NOTICE_MESSAGE);
    void answerPromise
      .then((text) => sendLongMessage(message, text))
      .catch(async (error: any) => {
        console.error(
          "[NaturalLanguage] 백그라운드 관리자 AI 답변 실패:",
          error.message,
        );
        await sendLongMessage(
          message,
          "관리자 AI 작업이 완료되지 못했습니다. 범위를 줄여 다시 요청해주세요.",
        );
      });

    return true;
  }

  if (backgroundNoticeTimer) {
    clearTimeout(backgroundNoticeTimer);
  }

  if (firstOutcome.kind === "answer") {
    await editProgressMessage(waitMessage, ORGANIZING_ANSWER_MESSAGE);
    await sendLongMessage(message, firstOutcome.text, waitMessage);
    return true;
  }

  try {
    throw firstOutcome.error;
  } catch (error: any) {
    console.error("[NaturalLanguage] 관리자 AI 답변 실패:", error.message);
    await waitMessage.edit("답변 생성 중 오류가 발생했습니다.");
  }

  return true;
};

export const handleNaturalLanguageMessage = async (
  message: Message,
): Promise<boolean> => {
  if (!isAdminDmMessage(message)) return false;
  return answerWithAdminAi(message);
};
