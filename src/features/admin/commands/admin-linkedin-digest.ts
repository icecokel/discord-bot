import type { Message } from "discord.js";
import { registerAdminCommand } from "../../../core/admin-middleware";
import { sendNotifications } from "../../../utils/notification-batch";
import { sendLinkedInDigest } from "../../linkedin-digest/linkedin-digest-service";

export const handleLinkedInDigest = async (message: Message): Promise<void> => {
  const result = await sendLinkedInDigest(
    process.env.ADMIN_ID,
    // The admin asked for it, so the digest is delivered now even during quiet hours.
    (ownerId, messages) => sendNotifications(message.client, ownerId, messages, { immediate: true }),
  );
  await message.reply({ content: result.detail, allowedMentions: { parse: [] } });
};

registerAdminCommand("링크드인", handleLinkedInDigest, "링크드인 새 메일 정리 즉시 받기 (매일 19:00 자동 발송)");
