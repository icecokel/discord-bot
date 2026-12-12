import { Message } from "discord.js";

const MAX_IMAGE_ATTACHMENTS = 4;
const MAX_CLAUDE_IMAGE_BYTES = 7_000_000;

type AttachmentLike = {
  id?: string;
  name?: string | null;
  contentType?: string | null;
  size?: number;
  url?: string;
};

type MessageWithAttachments = Pick<
  Message,
  "attachments" | "author" | "channel" | "content"
>;

const IMAGE_CONTENT_TYPES = new Set(["image/gif", "image/jpeg", "image/png", "image/webp"]);

const isImageAttachment = (attachment: AttachmentLike): boolean => {
  if (attachment.contentType?.startsWith("image/")) return true;
  return /\.(gif|jpe?g|png|webp)$/i.test(attachment.name || "");
};

const getAttachments = (message: MessageWithAttachments): AttachmentLike[] => {
  return [...(message.attachments?.values() || [])];
};

export const hasDiscordAttachments = (
  message: Partial<Pick<Message, "attachments">>,
): boolean => {
  return (message.attachments?.size || 0) > 0;
};

export const getDiscordImageUrls = (message: MessageWithAttachments): string[] => {
  return getAttachments(message)
    .filter((attachment) => (attachment.contentType
      ? IMAGE_CONTENT_TYPES.has(attachment.contentType)
      : /\.(gif|jpe?g|png|webp)$/i.test(attachment.name || "")) &&
      (attachment.size || 0) <= MAX_CLAUDE_IMAGE_BYTES &&
      attachment.url?.startsWith("https://"))
    .slice(0, MAX_IMAGE_ATTACHMENTS)
    .map((attachment) => attachment.url!);
};

/** Text context for Claude; supported images themselves are sent as image blocks (getDiscordImageUrls). */
export const buildDiscordMessageContext = async (
  message: MessageWithAttachments,
): Promise<string> => {
  const attachments = getAttachments(message);
  const imageUrls = getDiscordImageUrls(message);
  const parts: string[] = [
    "Discord bridge context:",
    "- Discord 쓰기/삭제/관리 도구는 제공되지 않습니다.",
    "- 최종 응답 전송은 discord-bot이 담당합니다.",
    "- 채널 히스토리는 제공되지 않습니다.",
    "",
    "현재 메시지:",
    `author_id: ${message.author.id}`,
    `author_tag: ${message.author.tag}`,
    `channel_id: ${message.channel.id}`,
    `channel_type: ${message.channel.type}`,
    `content: ${message.content.trim() || "(텍스트 없음)"}`,
  ];

  if (attachments.length === 0) {
    return parts.join("\n");
  }

  parts.push("", "첨부:");

  for (let index = 0; index < attachments.length; index += 1) {
    const attachment = attachments[index];
    const attachmentNumber = index + 1;
    const isImage = isImageAttachment(attachment);

    parts.push(
      `첨부 ${attachmentNumber}:`,
      `name: ${attachment.name || "(이름 없음)"}`,
      `content_type: ${attachment.contentType || "(unknown)"}`,
      `size_bytes: ${attachment.size || 0}`,
      `url: ${attachment.url || "(url 없음)"}`,
      `is_image: ${isImage}`,
      imageUrls.includes(attachment.url || "")
        ? "claude_image_status: included"
        : "claude_attachment_status: not_included (unsupported format, size, count or URL); do not claim to see this attachment",
    );
    if (index < attachments.length - 1) parts.push("");
  }

  return parts.join("\n");
};
