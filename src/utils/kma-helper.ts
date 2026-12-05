interface CurrentWeather {
  temp: number | null;
  sky: string;
  pty: string;
  pop: number | null;
  desc: string;
}

interface DailyTemperatures {
  min: number | null;
  max: number | null;
}

interface ForecastDay extends DailyTemperatures {
  date: string;
  popMax: number;
  temperatureChange?: DailyTemperatures;
}

interface DailySummary extends ForecastDay {
  sky: string;
}

interface TodaySummary extends ForecastDay {
  current: CurrentWeather | null;
}

type WeatherComparisonTarget = "today" | "tomorrow";

export interface ShortTermForecastResult {
  today: TodaySummary;
  tomorrow: DailySummary;
  dayAfter: DailySummary;
}

interface KmaResponse<T> {
  response?: {
    header?: {
      resultCode: string;
      resultMsg: string;
    };
    body?: {
      items?: {
        item: T[];
      };
    };
  };
}

interface ShortTermItem {
  baseDate: string;
  baseTime: string;
  category: string; // TMP, SKY, PTY, POP, ...
  fcstDate: string;
  fcstTime: string;
  fcstValue: string;
  nx: number;
  ny: number;
}

const MAX_ERROR_BODY_LENGTH = 180;

const getErrorBodyPreview = (body: string): string => {
  const cleaned = body.replace(/\s+/g, " ").trim();
  return cleaned.length > MAX_ERROR_BODY_LENGTH
    ? `${cleaned.slice(0, MAX_ERROR_BODY_LENGTH)}...`
    : cleaned;
};

const parseKmaJsonResponse = async <T>(
  res: Response,
  apiName: string,
): Promise<KmaResponse<T> | null> => {
  const bodyText = await res.text();

  if (!res.ok) {
    console.error(
      `[${apiName}] HTTP ${res.status} ${res.statusText}: ${getErrorBodyPreview(bodyText)}`,
    );
    return null;
  }

  try {
    return JSON.parse(bodyText) as KmaResponse<T>;
  } catch (error: any) {
    console.error(
      `[${apiName}] JSON 파싱 실패: ${getErrorBodyPreview(bodyText)} (${error.message})`,
    );
    return null;
  }
};

const getSky = (code: number): string => {
  if (code == 1) return "맑음 ☀️";
  if (code == 3) return "구름많음 🌥️";
  if (code == 4) return "흐림 ☁️";
  return "-";
};

const getPty = (code: number): string => {
  // 0(없음), 1(비), 2(비/눈), 3(눈), 4(소나기)
  if (code == 1) return "비 🌧️";
  if (code == 2) return "비/눈 🌨️";
  if (code == 3) return "눈 ❄️";
  if (code == 4) return "소나기 ☔";
  return "";
};

const shiftDate = (date: Date, days: number): Date => {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
};

const formatKmaDate = (date: Date): string =>
  date.toISOString().slice(0, 10).replace(/-/g, "");

const getBaseDateTime = () => {
  // 단기예보 Base_time: 02, 05, 08, 11, 14, 17, 20, 23 (3시간 간격)
  // API 제공은 발표 후 약 10분 뒤
  const kstTime = new Date(Date.now() + 9 * 60 * 60 * 1000);
  let hours = kstTime.getUTCHours();
  const minutes = kstTime.getUTCMinutes();

  const baseTimes = [2, 5, 8, 11, 14, 17, 20, 23];
  let baseTime = 23;
  let baseDate = formatKmaDate(kstTime);

  // 02:10 이전이면 어제 23시 데이터 사용
  if (hours < 2 || (hours === 2 && minutes < 10)) {
    baseDate = formatKmaDate(shiftDate(kstTime, -1));
    baseTime = 23;
  } else {
    if (minutes < 10) hours -= 1;
    for (const t of baseTimes) {
      if (hours >= t) baseTime = t;
    }
  }

  const baseTimeStr = String(baseTime).padStart(2, "0") + "00";
  return { baseDate, baseTimeStr, kstTime };
};

const fetchShortTermItems = async (
  nx: number,
  ny: number,
  baseDate: string,
  baseTime: string,
  signal?: AbortSignal,
): Promise<ShortTermItem[] | null> => {
  const shortEndPoint = process.env.WEATHER_SHORT_END_POINT;
  const shortApiKey = process.env.WEATHER_SHORT_API_KRY; // Typo in env maintained
  const url = `${shortEndPoint}/getVilageFcst?serviceKey=${shortApiKey}&pageNo=1&numOfRows=1000&dataType=JSON&base_date=${baseDate}&base_time=${baseTime}&nx=${nx}&ny=${ny}`;
  const res = await fetch(url, { signal });
  const data = await parseKmaJsonResponse<ShortTermItem>(res, "ShortTerm API");
  if (!data) return null;

  if (data.response?.header?.resultCode !== "00") {
    throw new Error(`KMA API Error: ${data.response?.header?.resultMsg}`);
  }

  return data.response?.body?.items?.item || [];
};

const readDailyTemperatures = (items: ShortTermItem[], date: string): DailyTemperatures => {
  const readTemperature = (category: "TMN" | "TMX"): number | null => {
    const raw = items.find(
      (item) => item.fcstDate === date && item.category === category,
    )?.fcstValue;
    const value = raw?.trim() ? Number(raw) : NaN;
    return value > -100 && value < 100 ? value : null;
  };

  return { min: readTemperature("TMN"), max: readTemperature("TMX") };
};

const fetchArchivedTemperatures = async (
  nx: number,
  ny: number,
  baseDate: string,
  baseTime: string,
  forecastDate: string,
): Promise<DailyTemperatures | null> => {
  try {
    const items = await fetchShortTermItems(nx, ny, baseDate, baseTime, AbortSignal.timeout(5000));
    return items ? readDailyTemperatures(items, forecastDate) : null;
  } catch (error) {
    console.error("ShortTerm API comparison error:", error);
    return null;
  }
};

const getTemperatureDifference = (current: number | null, previous: number | null): number | null =>
  current !== null && previous !== null ? current - previous : null;

export const getShortTermForecast = async (
  nx: number,
  ny: number,
  comparisonTarget?: WeatherComparisonTarget,
): Promise<ShortTermForecastResult | null> => {
  try {
    const { baseDate, baseTimeStr, kstTime } = getBaseDateTime();
    const items = await fetchShortTermItems(nx, ny, baseDate, baseTimeStr);
    if (!items) return null;

    const todayStr = formatKmaDate(kstTime);
    const tomorrowStr = formatKmaDate(shiftDate(kstTime, 1));
    const dayAfterStr = formatKmaDate(shiftDate(kstTime, 2));
    const latestTodayTemperatures = readDailyTemperatures(items, todayStr);
    const tomorrowTemperatures = readDailyTemperatures(items, tomorrowStr);
    const previousDate = comparisonTarget === "today" ? shiftDate(kstTime, -1) : kstTime;
    // The 05:00 issue can omit today's daily low, which the 02:00 issue includes.
    const needsEarlierToday = comparisonTarget === "today"
      && baseDate === todayStr && baseTimeStr > "0200"
      && (latestTodayTemperatures.min === null || latestTodayTemperatures.max === null);
    const [previousTemperatures, earlierTodayTemperatures] = await Promise.all([
      // The 23:00 issue before the comparison date covers its full day.
      comparisonTarget ? fetchArchivedTemperatures(
        nx, ny, formatKmaDate(shiftDate(previousDate, -1)), "2300", formatKmaDate(previousDate),
      ) : null,
      needsEarlierToday ? fetchArchivedTemperatures(nx, ny, todayStr, "0200", todayStr) : null,
    ]);
    const todayTemperatures = {
      min: latestTodayTemperatures.min ?? earlierTodayTemperatures?.min ?? null,
      max: latestTodayTemperatures.max ?? earlierTodayTemperatures?.max ?? null,
    };

    const currentHour = kstTime.getUTCHours();
    const currentHourStr = String(currentHour).padStart(2, "0") + "00";

    // 데이터 가공
    // 1. 현재 상태 (가장 가까운 미래)
    let current: CurrentWeather | null = null;
    let todayMax = -100;
    let todayMin = 100;
    const todayPops: number[] = [];

    // 2. 내일/모레 요약
    let tomorrowMin = 100,
      tomorrowMax = -100;
    const tomorrowSky: { [key: number]: number } = {};
    const tomorrowPty: { [key: number]: number } = {};
    const tomorrowPops: number[] = [];

    let dayAfterMin = 100,
      dayAfterMax = -100;
    const dayAfterSky: { [key: number]: number } = {};
    const dayAfterPty: { [key: number]: number } = {};
    const dayAfterPops: number[] = [];

    items.forEach((item) => {
      const val = Number(item.fcstValue);

      // 오늘 데이터 집계
      if (item.fcstDate === todayStr) {
        if (item.category === "TMP") {
          if (val > todayMax) todayMax = val;
          if (val < todayMin) todayMin = val;
        }
        if (item.category === "POP") {
          todayPops.push(val);
        }
      }

      // 내일 데이터
      if (item.fcstDate === tomorrowStr) {
        if (item.category === "TMP") {
          if (val > tomorrowMax) tomorrowMax = val;
          if (val < tomorrowMin) tomorrowMin = val;
        }
        if (item.category === "SKY") {
          tomorrowSky[val] = (tomorrowSky[val] || 0) + 1;
        }
        if (item.category === "PTY" && val > 0) {
          tomorrowPty[val] = (tomorrowPty[val] || 0) + 1;
        }
        if (item.category === "POP") {
          tomorrowPops.push(val);
        }
      }

      // 모레 데이터
      if (item.fcstDate === dayAfterStr) {
        if (item.category === "TMP") {
          if (val > dayAfterMax) dayAfterMax = val;
          if (val < dayAfterMin) dayAfterMin = val;
        }
        if (item.category === "SKY") {
          dayAfterSky[val] = (dayAfterSky[val] || 0) + 1;
        }
        if (item.category === "PTY" && val > 0) {
          dayAfterPty[val] = (dayAfterPty[val] || 0) + 1;
        }
        if (item.category === "POP") {
          dayAfterPops.push(val);
        }
      }
    });

    // 현재 날씨 찾기 (TMP, SKY, PTY, POP 따로 찾아서 조합)
    const currentItems = items.filter(
      (i) => i.fcstDate === todayStr && i.fcstTime >= currentHourStr,
    );
    // Sort by time
    currentItems.sort((a, b) => Number(a.fcstTime) - Number(b.fcstTime));

    if (currentItems.length > 0) {
      const nearestTime = currentItems[0].fcstTime;
      const nearestSet = currentItems.filter((i) => i.fcstTime === nearestTime);

      const getVal = (cat: string): number | null => {
        const found = nearestSet.find((i) => i.category === cat);
        return found ? Number(found.fcstValue) : null;
      };

      const sky = getVal("SKY");
      const pty = getVal("PTY");
      const tmp = getVal("TMP");
      const pop = getVal("POP");

      if (sky !== null && pty !== null) {
        current = {
          temp: tmp,
          sky: getSky(sky),
          pty: getPty(pty),
          pop: pop,
          desc: `${getSky(sky)}${getPty(pty) ? "/" + getPty(pty) : ""}`,
        };
      }
    }

    // 최빈값 계산 헬퍼
    const getMode = (obj: { [key: number]: number }): number => {
      let maxKey: string | null = null;
      let maxVal = -1;
      for (const [k, v] of Object.entries(obj)) {
        if (v > maxVal) {
          maxVal = v;
          maxKey = k;
        }
      }
      return maxKey ? Number(maxKey) : 0;
    };

    const getDailyCondition = (
      skyCounts: { [key: number]: number },
      ptyCounts: { [key: number]: number },
    ): string => {
      const ptyMode = getMode(ptyCounts);
      if (ptyMode > 0) return getPty(ptyMode);
      return getSky(getMode(skyCounts));
    };

    const result: ShortTermForecastResult = {
      today: {
        date: todayStr,
        current: current,
        min: todayTemperatures.min ?? (todayMin === 100 ? null : todayMin),
        max: todayTemperatures.max ?? (todayMax === -100 ? null : todayMax),
        popMax: todayPops.length > 0 ? Math.max(...todayPops) : 0,
      },
      tomorrow: {
        date: tomorrowStr,
        min: tomorrowTemperatures.min ?? (tomorrowMin === 100 ? null : tomorrowMin),
        max: tomorrowTemperatures.max ?? (tomorrowMax === -100 ? null : tomorrowMax),
        sky: getDailyCondition(tomorrowSky, tomorrowPty),
        popMax: tomorrowPops.length > 0 ? Math.max(...tomorrowPops) : 0,
      },
      dayAfter: {
        date: dayAfterStr,
        min: dayAfterMin === 100 ? null : dayAfterMin,
        max: dayAfterMax === -100 ? null : dayAfterMax,
        sky: getDailyCondition(dayAfterSky, dayAfterPty),
        popMax: dayAfterPops.length > 0 ? Math.max(...dayAfterPops) : 0,
      },
    };

    if (comparisonTarget && previousTemperatures) {
      const temperatures = comparisonTarget === "today" ? todayTemperatures : tomorrowTemperatures;
      result[comparisonTarget].temperatureChange = {
        min: getTemperatureDifference(temperatures.min, previousTemperatures.min),
        max: getTemperatureDifference(temperatures.max, previousTemperatures.max),
      };
    }

    return result;
  } catch (error) {
    console.error("ShortTerm API Error:", error);
    return null;
  }
};

export const getMidTermForecast = async (regId: string): Promise<any> => {
  if (!regId) return null;
  try {
    // 발표 시각(tmFc) 계산 (중기: 06, 18시)
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const kstTime = new Date(utc + 9 * 60 * 60 * 1000);
    const year = kstTime.getFullYear();
    const month = String(kstTime.getMonth() + 1).padStart(2, "0");
    const day = String(kstTime.getDate()).padStart(2, "0");
    const hours = kstTime.getHours();

    let tmFc = "";
    if (hours >= 18) tmFc = `${year}${month}${day}1800`;
    else if (hours >= 6) tmFc = `${year}${month}${day}0600`;
    else {
      const yesterday = new Date(kstTime);
      yesterday.setDate(yesterday.getDate() - 1);
      const yYear = yesterday.getFullYear();
      const yMonth = String(yesterday.getMonth() + 1).padStart(2, "0");
      const yDay = String(yesterday.getDate()).padStart(2, "0");
      tmFc = `${yYear}${yMonth}${yDay}1800`;
    }

    const midEndPoint = process.env.WEATHER_MIDDLE_END_POINT;
    const midApiKey = process.env.WEATHER_MIDDLE_API_KEY;

    const url = `${midEndPoint}/getMidLandFcst?serviceKey=${midApiKey}&pageNo=1&numOfRows=10&dataType=JSON&regId=${regId}&tmFc=${tmFc}`;

    const res = await fetch(url);
    const data = await parseKmaJsonResponse<any>(res, "MidTerm API");
    if (!data) return null;

    if (data.response?.header?.resultCode !== "00") {
      console.error(
        `MidTerm API Error: ${data.response?.header?.resultMsg || "Unknown"}`,
      );
      return null;
    }

    const item = data.response?.body?.items?.item
      ? data.response.body.items.item[0]
      : null;
    return item; // 3~10일 정보 포함
  } catch (error) {
    console.error("MidTerm API Error:", error);
    return null;
  }
};
