import type { ScheduleTaskResult } from "../../core/scheduler/schedule-types";
import { getErrorMessage } from "../../utils/error-message";
import type { NotificationSender } from "../../utils/notification-batch";
import { checkForNewJobPostings, markJobPostingsAsNotified } from "./job-monitor-service";
import type { JobMonitorCheckResult } from "./job-monitor-service";
import { buildJobPostingNotificationChunks } from "./job-notification-message";

export const sendJobPostingNotifications = async (
  ownerId: string | undefined,
  send: NotificationSender,
): Promise<ScheduleTaskResult> => {
  if (!ownerId) {
    return { status: "failure", detail: "ADMIN_ID가 설정되지 않았습니다." };
  }

  let result: JobMonitorCheckResult;
  try {
    result = await checkForNewJobPostings();
  } catch (error) {
    return {
      status: "failure",
      detail: `채용공고 확인 실패: ${getErrorMessage(error)}`,
    };
  }

  const failedCompanies = result.failures.map(
    ({ companyName, reason }) => `${companyName}(${reason})`,
  );
  const failureDetail =
    failedCompanies.length > 0
      ? ` · 조회 실패: ${failedCompanies.join(", ")}`
      : "";

  if (result.successfulCompanyCount === 0) {
    return {
      status: "failure",
      detail: `모든 채용 사이트 조회에 실패했습니다.${failureDetail}`,
    };
  }

  if (result.newPostings.length === 0) {
    const initializedDetail =
      result.initializedCompanies.length > 0
        ? ` · 기준선 생성: ${result.initializedCompanies.join(", ")}`
        : "";
    return {
      status: result.failures.length > 0 ? "partial" : "success",
      detail:
        `${result.successfulCompanyCount}개 회사 ${result.totalPostingCount}개 공고 확인 · 신규 없음` +
        initializedDetail +
        failureDetail,
    };
  }

  try {
    const messages = buildJobPostingNotificationChunks(result.newPostings);
    await send(ownerId, messages.map(({ content, postings }) => ({
      content,
      onSent: () => markJobPostingsAsNotified(postings),
    })));

    return {
      status: result.failures.length > 0 ? "partial" : "success",
      detail:
        `신규 채용공고 ${result.newPostings.length}건 알림 등록` +
        failureDetail,
    };
  } catch (error) {
    return {
      status: "failure",
      detail: `채용공고 알림 등록 또는 이력 저장 실패: ${getErrorMessage(error)}`,
    };
  }
};
