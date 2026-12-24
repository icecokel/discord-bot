import type { ScheduleTaskResult } from "../../core/scheduler/schedule-types";
import kmaData from "../../data/kma-data.json";
import { getErrorMessage } from "../../utils/error-message";
import { getShortTermForecast } from "../../utils/kma-helper";
import type { NotificationSender } from "../../utils/notification-batch";
import {
  buildServerHealthBriefingLine,
  collectServerHealth,
} from "../../utils/server-health";
import { buildMorningBriefingContent } from "./morning-briefing-message";
import {
  buildTodayWeatherNotification,
  buildTomorrowWeatherNotification,
} from "./weather-notification-message";

type WeatherNotificationTarget = "today" | "tomorrow";

const DEFAULT_ADMIN_WEATHER_REGION = "서울";

export const resolveAdminWeatherRegion = (): string =>
  process.env.WEATHER_ADMIN_REGION?.trim() || DEFAULT_ADMIN_WEATHER_REGION;

const resolveWeatherCoordinates = (
  region: string,
): { nx: number; ny: number } | null => {
  const regions = kmaData as Record<string, { nx: number; ny: number }>;
  return regions[region.trim()] || null;
};

const buildWeatherLine = async (
  region: string,
  target: WeatherNotificationTarget,
): Promise<{ line: string; error?: string }> => {
  const coordinates = resolveWeatherCoordinates(region);
  if (!coordinates) {
    return {
      line: `🌤️ ${region} 날씨 | 지역 좌표를 찾지 못했습니다.`,
      error: `지역 "${region}" 좌표 없음`,
    };
  }

  try {
    const weatherData = await getShortTermForecast(
      coordinates.nx,
      coordinates.ny,
      target,
    );
    if (!weatherData) {
      return {
        line: `🌤️ ${region} 날씨 | 예보를 불러오지 못했습니다.`,
        error: "날씨 데이터 조회 실패",
      };
    }

    return {
      line:
        target === "today"
          ? buildTodayWeatherNotification(region, weatherData.today)
          : buildTomorrowWeatherNotification(region, weatherData.tomorrow),
    };
  } catch (error) {
    const detail = getErrorMessage(error);
    return {
      line: `🌤️ ${region} 날씨 | 예보를 불러오지 못했습니다.`,
      error: detail,
    };
  }
};

export const sendMorningBriefing = async (
  ownerId: string | undefined,
  send: NotificationSender,
): Promise<ScheduleTaskResult> => {
  if (!ownerId) {
    return { status: "failure", detail: "ADMIN_ID가 설정되지 않았습니다." };
  }

  const unavailableSections: string[] = [];
  const partialDetails: string[] = [];
  const weather = await buildWeatherLine(resolveAdminWeatherRegion(), "today");

  if (weather.error) {
    unavailableSections.push("날씨");
    partialDetails.push(weather.error);
  }

  const serverHealth = collectServerHealth();
  if (serverHealth.diskUsagePercent === null) {
    unavailableSections.push("서버 디스크");
    partialDetails.push("서버 디스크 상태 확인 실패");
  }
  if (serverHealth.memoryAvailablePercent === null) {
    unavailableSections.push("서버 메모리");
    partialDetails.push("서버 메모리 상태 확인 실패");
  }

  const content = buildMorningBriefingContent(
    weather.line,
    serverHealth.warnings.length > 0
      ? buildServerHealthBriefingLine(serverHealth)
      : undefined,
    unavailableSections,
  );

  try {
    await send(ownerId, [{ content }]);

    const serverWarnings = serverHealth.warnings.length;
    const details = [...partialDetails];
    if (serverWarnings > 0) {
      details.push(`서버 주의 ${serverWarnings}건`);
    }

    return {
      status: partialDetails.length > 0 ? "partial" : "success",
      detail:
        details.length > 0
          ? details.join(" · ")
          : "오늘 날씨 알림 등록",
    };
  } catch (error) {
    return {
      status: "failure",
      detail: `알림 등록 실패: ${getErrorMessage(error)}`,
    };
  }
};

export const sendTomorrowWeather = async (
  ownerId: string | undefined,
  send: NotificationSender,
): Promise<ScheduleTaskResult> => {
  if (!ownerId) {
    return { status: "failure", detail: "ADMIN_ID가 설정되지 않았습니다." };
  }

  const weather = await buildWeatherLine(resolveAdminWeatherRegion(), "tomorrow");
  if (weather.error) {
    return { status: "failure", detail: weather.error };
  }

  try {
    await send(ownerId, [{ content: weather.line }]);
    return { status: "success", detail: "내일 날씨 알림 등록" };
  } catch (error) {
    return {
      status: "failure",
      detail: `알림 등록 실패: ${getErrorMessage(error)}`,
    };
  }
};
