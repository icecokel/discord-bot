import type { Client } from "discord.js";
import type { NotificationSender } from "../../utils/notification-batch";
import type { ScheduleInfo } from "../../utils/schedule-run-store";

export interface ScheduleTaskResult {
  status: "success" | "partial" | "failure";
  detail: string;
}

export interface ScheduleContext {
  client: Client;
  ownerId: string | undefined;
  send: NotificationSender;
}

export interface ScheduleDefinition extends ScheduleInfo {
  /** 없으면 항상 활성이다. */
  isEnabled?: () => boolean;
  run: (context: ScheduleContext) => Promise<ScheduleTaskResult>;
}
