import type { Destination } from "../../utils/zerocola-outbox";
import { PrivateScheduler } from "./private-scheduler";

export const initializeSchedulers = (client: Destination): void => {
  console.log("[Scheduler] 스케줄러 초기화 시작...");

  const privateScheduler = new PrivateScheduler(client);
  privateScheduler.start();

  console.log("[Scheduler] 모든 스케줄러 초기화 완료");
};
