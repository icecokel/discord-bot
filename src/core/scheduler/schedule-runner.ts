import { getErrorMessage } from "../../utils/error-message";
import {
  recordScheduleRunCompletion,
  recordScheduleRunFailure,
  recordScheduleRunStart,
} from "../../utils/schedule-run-store";
import type {
  ScheduleContext,
  ScheduleDefinition,
  ScheduleTaskResult,
} from "./schedule-types";

export interface ScheduleRunResult {
  status: ScheduleTaskResult["status"] | "skipped";
  detail: string;
}

// 프로세스 안에서만 유효한 잠금이다. 봇은 한 프로세스로만 실행한다.
const running = new Set<string>();

/** 원장 저장 실패는 로그만 남기고 스케줄 실행을 막지 않는다. */
const record = (label: string, step: string, write: () => boolean): void => {
  const message = `[PrivateScheduler] ${label} ${step} 기록 저장 실패`;
  try {
    if (!write()) console.error(message);
  } catch (error) {
    console.error(`${message}:`, getErrorMessage(error));
  }
};

/**
 * 스케줄 하나를 실행하고 결과를 실행 원장에 남긴다. 정해진 시각의 실행과 관리자의 수동 실행이
 * 모두 이 함수를 거치므로 같은 작업이 겹쳐 돌지 않는다. 오류는 던지지 않고 failure로 돌려준다.
 */
export const runSchedule = async (
  schedule: ScheduleDefinition,
  context: ScheduleContext,
): Promise<ScheduleRunResult> => {
  const { id, label } = schedule;
  if (running.has(id)) {
    return { status: "skipped", detail: `${label} 작업이 이미 실행 중입니다.` };
  }

  running.add(id);
  try {
    record(label, "시작", () => recordScheduleRunStart(schedule));
    console.log(`[PrivateScheduler] ${label} 시작`);

    let result: ScheduleTaskResult;
    try {
      result = await schedule.run(context);
    } catch (error) {
      result = { status: "failure", detail: getErrorMessage(error) };
    }

    const { status, detail } = result;
    if (status === "failure") {
      record(label, "실패", () => recordScheduleRunFailure(schedule, detail));
      console.error(`[PrivateScheduler] ${label} 실패:`, detail);
    } else {
      record(label, "완료", () => recordScheduleRunCompletion(schedule, status, detail));
      console.log(`[PrivateScheduler] ${label} ${status === "partial" ? "일부 성공" : "완료"}: ${detail}`);
    }
    return result;
  } finally {
    running.delete(id);
  }
};
