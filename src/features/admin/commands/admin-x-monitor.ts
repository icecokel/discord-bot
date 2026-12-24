import type { Message } from "discord.js";
import { registerAdminCommand } from "../../../core/admin-middleware";
import { isScheduleEnabled, X_PROFILE_SCHEDULE } from "../../../core/scheduler/schedule-definitions";
import { runSchedule } from "../../../core/scheduler/schedule-runner";
import { sendNotifications } from "../../../utils/notification-batch";

export const handleXMonitor = async (message: Message): Promise<void> => {
  const { client } = message;
  const { detail } = isScheduleEnabled(X_PROFILE_SCHEDULE)
    ? await runSchedule(X_PROFILE_SCHEDULE, {
        client,
        ownerId: process.env.ADMIN_ID,
        send: (ownerId, messages) => sendNotifications(client, ownerId, messages),
      })
    : { detail: "X_MONITOR_ENABLED=true 설정이 필요합니다." };
  await message.reply({ content: detail, allowedMentions: { parse: [] } });
};

registerAdminCommand("X확인", handleXMonitor, "X 새 게시물 확인 (야간에는 알림 보류)");
