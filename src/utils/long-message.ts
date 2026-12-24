import type { Message, SendableChannels } from "discord.js";

// Discord allows 2,000 characters; keep some room.
const CHUNK_PATTERN = /[\s\S]{1,1900}/g;
const EMPTY_ANSWER_MESSAGE = "답변을 생성하지 못했습니다.";

/**
 * Sends text of any length to the message's channel, split to fit Discord's limit.
 * With `firstMessage`, the first chunk replaces that message (e.g. a "working on it" notice).
 */
export const sendLongMessage = async (
  message: Message,
  text: string,
  firstMessage?: Pick<Message, "edit">,
): Promise<void> => {
  const channel = message.channel as SendableChannels;
  const [first = EMPTY_ANSWER_MESSAGE, ...rest] = text.match(CHUNK_PATTERN) || [];

  if (firstMessage) await firstMessage.edit(first);
  else await channel.send(first);
  for (const chunk of rest) await channel.send(chunk);
};
