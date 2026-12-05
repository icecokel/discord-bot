require("ts-node/register/transpile-only");

const {
  buildTodayWeatherNotification,
  buildTomorrowWeatherNotification,
} = require("../src/features/tools/weather-notification-message");

describe("Weather notification message builder", () => {
  test("builds today notification with current condition, min/max and precipitation", () => {
    expect(
      buildTodayWeatherNotification("서울", {
        date: "20260708",
        current: {
          temp: 12,
          sky: "흐림 ☁️",
          pty: "비 🌧️",
          pop: 60,
          desc: "흐림 ☁️/비 🌧️",
        },
        min: 8,
        max: 17,
        popMax: 30,
        temperatureChange: { min: -2, max: 17.1 - 16.9 },
      }),
    ).toBe(
      "🌤️ 서울 오늘(7/8) | 흐림 ☁️/비 🌧️ · 강수 30% | 8~17° (어제 대비 -0.9°)",
    );
  });

  test.each([
    [{ min: -1, max: 1 }, " (오늘 대비 0°)"],
    [{ min: -1, max: 1.1 }, " (오늘 대비 +0.05°)"],
    [{ min: null, max: 0 }, ""],
  ])("builds tomorrow notification with comparison data %j", (temperatureChange, comparison) => {
    expect(
      buildTomorrowWeatherNotification("부산", {
        date: "20260709",
        min: 10,
        max: 19,
        sky: "구름많음 🌥️",
        popMax: 20,
        temperatureChange,
      }),
    ).toBe(
      `🌙 부산 내일(7/9) | 구름많음 🌥️ · 강수 20% | 10~19°${comparison}`,
    );
  });

  test("falls back to placeholder when temperatures are missing", () => {
    expect(
      buildTomorrowWeatherNotification("제주", {
        date: "20260709",
        min: null,
        max: null,
        sky: "",
        popMax: 0,
      }),
    ).toBe("🌙 제주 내일(7/9) | - · 강수 0% | 기온 -");
  });
});
