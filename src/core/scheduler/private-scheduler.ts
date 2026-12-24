import cron from "node-cron";
import type { Client } from "discord.js";
import { runNotificationBatch } from "../../utils/notification-batch";
import type { NotificationSender } from "../../utils/notification-batch";
import { getKstHour } from "../../utils/quiet-hours";
import { registerScheduleDefinitions } from "../../utils/schedule-run-store";
import { getEnabledScheduleDefinitions } from "./schedule-definitions";
import { runSchedule } from "./schedule-runner";
import type { ScheduleDefinition } from "./schedule-types";

// KST는 UTC와 정시 단위로만 차이 나므로 분은 그대로 비교한다.
const isDue = (schedule: ScheduleDefinition, date: Date): boolean =>
  schedule.hours.includes(getKstHour(date)) &&
  schedule.minutes.includes(date.getUTCMinutes());

export class PrivateScheduler {
  constructor(private readonly client: Client) {}

  public start(): void {
    try {
      if (!registerScheduleDefinitions(getEnabledScheduleDefinitions())) {
        console.error("[PrivateScheduler] 스케줄 실행 원장 초기화에 실패했습니다.");
      }
    } catch (error) {
      console.error("[PrivateScheduler] 스케줄 실행 원장 초기화에 실패했습니다.");
    }
    cron.schedule("* * * * *", ({ date }) => this.runDueSchedules(date), {
      timezone: "Asia/Seoul",
    });
    console.log("[PrivateScheduler] 같은 시각의 관리자 DM을 모아 보내는 스케줄러가 시작되었습니다.");
  }

  /**
   * Every minute: run due schedules (they only queue notifications), then dispatch the queue.
   * Dispatch also delivers retries and releases the overnight hold when quiet hours end.
   */
  public async runDueSchedules(date: Date): Promise<void> {
    const due = getEnabledScheduleDefinitions().filter((schedule) => isDue(schedule, date));
    const tasks = due.map((schedule) => (send: NotificationSender) =>
      runSchedule(schedule, { client: this.client, ownerId: process.env.ADMIN_ID, send }));
    await runNotificationBatch(this.client, tasks, { now: () => date });
  }
}
