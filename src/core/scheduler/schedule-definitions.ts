export interface ScheduleDefinition {
  id:
    | "morning-briefing"
    | "tomorrow-weather"
    | "job-postings"
    | "x-profile"
    | "github-actions"
    | "gmail"
    | "github-trending"
    | "linkedin-digest";
  label: string;
  cron: string;
  hour: number;
  hours?: readonly number[];
  minute: number;
  minutes?: readonly number[];
  timezone: "Asia/Seoul";
}

export const MORNING_BRIEFING_SCHEDULE: ScheduleDefinition = {
  id: "morning-briefing",
  label: "아침 브리핑",
  cron: "0 6 * * *",
  hour: 6,
  minute: 0,
  timezone: "Asia/Seoul",
};

export const TOMORROW_WEATHER_SCHEDULE: ScheduleDefinition = {
  id: "tomorrow-weather",
  label: "내일 날씨",
  cron: "30 22 * * *",
  hour: 22,
  minute: 30,
  timezone: "Asia/Seoul",
};

export const JOB_POSTINGS_SCHEDULE: ScheduleDefinition = {
  id: "job-postings",
  label: "채용공고",
  cron: "0 7,13,19 * * *",
  hour: 7,
  hours: [7, 13, 19],
  minute: 0,
  timezone: "Asia/Seoul",
};

export const GITHUB_TRENDING_SCHEDULE: ScheduleDefinition = {
  id: "github-trending",
  label: "깃 트렌드",
  cron: "0 10 * * *",
  hour: 10,
  minute: 0,
  timezone: "Asia/Seoul",
};

export const SCHEDULE_DEFINITIONS: ScheduleDefinition[] = [
  MORNING_BRIEFING_SCHEDULE,
  TOMORROW_WEATHER_SCHEDULE,
  JOB_POSTINGS_SCHEDULE,
];

export const X_PROFILE_SCHEDULE: ScheduleDefinition = {
  id: "x-profile",
  label: "X 업데이트",
  cron: "*/20 * * * *",
  hour: 0,
  hours: Array.from({ length: 24 }, (_, hour) => hour),
  minute: 0,
  minutes: [0, 20, 40],
  timezone: "Asia/Seoul",
};

// 실패 알림이 늦으면 다음 배포·smoke까지 문제가 이어지므로 10분마다 확인한다.
// 워크플로 2개 기준 시간당 12회로, 토큰 없는 GitHub API 한도(시간당 60회)의 1/5이다.
export const GITHUB_ACTIONS_SCHEDULE: ScheduleDefinition = {
  id: "github-actions",
  label: "GitHub Actions 감시",
  cron: "*/10 * * * *",
  hour: 0,
  hours: Array.from({ length: 24 }, (_, hour) => hour),
  minute: 0,
  minutes: [0, 10, 20, 30, 40, 50],
  timezone: "Asia/Seoul",
};

// 채용 관련 메일은 급하지 않으므로 매시 정각에 한 번 모아서 확인한다.
export const GMAIL_SCHEDULE: ScheduleDefinition = {
  id: "gmail",
  label: "Gmail 채용 메일",
  cron: "0 * * * *",
  hour: 0,
  hours: Array.from({ length: 24 }, (_, hour) => hour),
  minute: 0,
  timezone: "Asia/Seoul",
};

// 저녁 채용공고 알림과 같은 시각이라 한 DM으로 묶인다.
export const LINKEDIN_DIGEST_SCHEDULE: ScheduleDefinition = {
  id: "linkedin-digest",
  label: "링크드인 정리",
  cron: "0 19 * * *",
  hour: 19,
  minute: 0,
  timezone: "Asia/Seoul",
};

export const isXMonitorEnabled = (): boolean => process.env.X_MONITOR_ENABLED === "true";

// 공개 데이터라 비밀값 없이 동작하므로 기본 활성화하고, 명시적으로 끌 때만 비활성화한다.
export const isGitHubTrendingEnabled = (): boolean =>
  !/^(false|0|off|no)$/i.test(process.env.GITHUB_TRENDING_ENABLED?.trim() || "");

export const isGmailMonitorEnabled = (): boolean => process.env.GMAIL_MONITOR_ENABLED === "true";

// Gmail 알림에서 뺀 링크드인 메일을 대신 정리하므로 Gmail 알림과 함께 켜지고, 이것만 따로 끌 수 있다.
export const isLinkedInDigestEnabled = (): boolean =>
  isGmailMonitorEnabled() &&
  !/^(false|0|off|no)$/i.test(process.env.LINKEDIN_DIGEST_ENABLED?.trim() || "");

// 공개 저장소라 토큰 없이 동작하므로 기본 활성화하고, 명시적으로 끌 때만 비활성화한다.
export const isGitHubActionsMonitorEnabled = (): boolean =>
  !/^(false|0|off|no)$/i.test(process.env.GITHUB_ACTIONS_MONITOR_ENABLED?.trim() || "");

export const getEnabledScheduleDefinitions = (): ScheduleDefinition[] => [
  ...SCHEDULE_DEFINITIONS,
  ...(isXMonitorEnabled() ? [X_PROFILE_SCHEDULE] : []),
  ...(isGitHubActionsMonitorEnabled() ? [GITHUB_ACTIONS_SCHEDULE] : []),
  ...(isGmailMonitorEnabled() ? [GMAIL_SCHEDULE] : []),
  ...(isGitHubTrendingEnabled() ? [GITHUB_TRENDING_SCHEDULE] : []),
  ...(isLinkedInDigestEnabled() ? [LINKEDIN_DIGEST_SCHEDULE] : []),
];
