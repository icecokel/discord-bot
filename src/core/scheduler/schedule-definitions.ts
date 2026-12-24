import { runGitHubActionsMonitor } from "../../features/github-actions-monitor/github-actions-monitor-service";
import { sendGitHubTrending } from "../../features/github-trending/github-trending-service";
import { sendJobPostingNotifications } from "../../features/job-monitor/job-posting-notifier";
import {
  sendMorningBriefing,
  sendTomorrowWeather,
} from "../../features/tools/weather-notifier";
import { runXMonitor } from "../../features/x-monitor/x-monitor-service";
import type { ScheduleDefinition } from "./schedule-types";

const EVERY_HOUR = Array.from({ length: 24 }, (_, hour) => hour);

/** 비밀값 없이 동작하는 기능은 기본으로 켜고, 명시적으로 끌 때만 비활성화한다. */
const unlessTurnedOff = (envName: string) => (): boolean =>
  !/^(false|0|off|no)$/i.test(process.env[envName]?.trim() || "");

// /관리자 X확인도 같은 정의로 실행하므로 이름을 붙여 둔다.
export const X_PROFILE_SCHEDULE: ScheduleDefinition = {
  id: "x-profile",
  label: "X 업데이트",
  hours: EVERY_HOUR,
  minutes: [0, 20, 40],
  isEnabled: () => process.env.X_MONITOR_ENABLED === "true",
  run: ({ client, send }) => runXMonitor(client, undefined, send),
};

/**
 * 모든 스케줄의 유일한 정의다. 추가·삭제·시각 변경은 여기만 고치면 실행, 실행 원장,
 * /관리자 스케줄상태에 함께 반영된다. 같은 시각의 알림은 이 순서대로 한 DM에 합친다.
 */
export const SCHEDULE_DEFINITIONS: readonly ScheduleDefinition[] = [
  {
    id: "morning-briefing",
    label: "아침 브리핑",
    hours: [6],
    minutes: [0],
    run: ({ ownerId, send }) => sendMorningBriefing(ownerId, send),
  },
  {
    id: "tomorrow-weather",
    label: "내일 날씨",
    hours: [22],
    minutes: [30],
    run: ({ ownerId, send }) => sendTomorrowWeather(ownerId, send),
  },
  {
    id: "job-postings",
    label: "채용공고",
    hours: [7, 13, 19],
    minutes: [0],
    run: ({ ownerId, send }) => sendJobPostingNotifications(ownerId, send),
  },
  X_PROFILE_SCHEDULE,
  {
    // 실패 알림이 늦으면 다음 배포·smoke까지 문제가 이어지므로 10분마다 확인한다.
    // 워크플로 2개 기준 시간당 12회로, 토큰 없는 GitHub API 한도(시간당 60회)의 1/5이다.
    id: "github-actions",
    label: "GitHub Actions 감시",
    hours: EVERY_HOUR,
    minutes: [0, 10, 20, 30, 40, 50],
    isEnabled: unlessTurnedOff("GITHUB_ACTIONS_MONITOR_ENABLED"),
    run: ({ ownerId, send }) => runGitHubActionsMonitor(send, ownerId),
  },
  {
    id: "github-trending",
    label: "깃 트렌드",
    hours: [10],
    minutes: [0],
    isEnabled: unlessTurnedOff("GITHUB_TRENDING_ENABLED"),
    run: ({ ownerId, send }) => sendGitHubTrending(ownerId, send),
  },
];

export const isScheduleEnabled = (schedule: ScheduleDefinition): boolean =>
  schedule.isEnabled?.() ?? true;

export const getEnabledScheduleDefinitions = (): ScheduleDefinition[] =>
  SCHEDULE_DEFINITIONS.filter(isScheduleEnabled);
