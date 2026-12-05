require("ts-node/register/transpile-only");

describe("schedule run store", () => {
  let stored;

  beforeEach(() => {
    stored = { jobs: {} };
    jest.resetModules();
    jest.doMock("../src/utils/file-manager", () => ({
      readJson: jest.fn(() => stored),
      writeJson: jest.fn((filename, data) => {
        stored = data;
        return true;
      }),
    }));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  test("calculates the next daily run in Asia/Seoul", () => {
    const { MORNING_BRIEFING_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const { getNextScheduleRunAt } = require("../src/utils/schedule-run-store");

    expect(
      getNextScheduleRunAt(
        MORNING_BRIEFING_SCHEDULE,
        new Date("2026-07-17T20:30:00.000Z"),
      ),
    ).toBe("2026-07-17T21:00:00.000Z");
    expect(
      getNextScheduleRunAt(
        MORNING_BRIEFING_SCHEDULE,
        new Date("2026-07-17T21:00:00.000Z"),
      ),
    ).toBe("2026-07-18T21:00:00.000Z");
  });

  test("calculates the next three-times-daily job crawl in Asia/Seoul", () => {
    const { JOB_POSTINGS_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const { getNextScheduleRunAt } = require("../src/utils/schedule-run-store");

    expect(
      getNextScheduleRunAt(
        JOB_POSTINGS_SCHEDULE,
        new Date("2026-07-18T01:00:00.000Z"),
      ),
    ).toBe("2026-07-18T04:00:00.000Z");
    expect(
      getNextScheduleRunAt(
        JOB_POSTINGS_SCHEDULE,
        new Date("2026-07-18T09:00:00.000Z"),
      ),
    ).toBe("2026-07-18T10:00:00.000Z");
  });

  test("persists attempts, partial completion and the previous timestamps", () => {
    const { MORNING_BRIEFING_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const {
      getScheduleRunRecords,
      recordScheduleRunCompletion,
      recordScheduleRunStart,
      registerScheduleDefinitions,
    } = require("../src/utils/schedule-run-store");
    const start = new Date("2026-07-17T21:00:00.000Z");
    const completed = new Date("2026-07-17T21:03:00.000Z");

    registerScheduleDefinitions([MORNING_BRIEFING_SCHEDULE], start);
    recordScheduleRunStart(MORNING_BRIEFING_SCHEDULE, start);
    recordScheduleRunCompletion(
      MORNING_BRIEFING_SCHEDULE,
      "partial",
      "서버 상태 확인 실패",
      completed,
    );

    expect(getScheduleRunRecords()).toEqual([
      expect.objectContaining({
        jobId: "morning-briefing",
        status: "partial",
        lastAttemptAt: start.toISOString(),
        lastCompletedAt: completed.toISOString(),
        lastSuccessAt: completed.toISOString(),
        nextRunAt: "2026-07-18T21:00:00.000Z",
        detail: "서버 상태 확인 실패",
      }),
    ]);
  });

  test("keeps the last success when a later run fails", () => {
    const { TOMORROW_WEATHER_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const {
      getScheduleRunRecords,
      recordScheduleRunCompletion,
      recordScheduleRunFailure,
      recordScheduleRunStart,
    } = require("../src/utils/schedule-run-store");
    const firstRun = new Date("2026-07-17T13:30:00.000Z");
    const failedRun = new Date("2026-07-18T13:30:00.000Z");

    recordScheduleRunStart(TOMORROW_WEATHER_SCHEDULE, firstRun);
    recordScheduleRunCompletion(
      TOMORROW_WEATHER_SCHEDULE,
      "success",
      "전송 완료",
      firstRun,
    );
    recordScheduleRunStart(TOMORROW_WEATHER_SCHEDULE, failedRun);
    recordScheduleRunFailure(
      TOMORROW_WEATHER_SCHEDULE,
      "날씨 조회 실패",
      failedRun,
    );

    expect(getScheduleRunRecords()[0]).toMatchObject({
      status: "failure",
      lastSuccessAt: firstRun.toISOString(),
      lastFailureAt: failedRun.toISOString(),
      detail: "날씨 조회 실패",
    });
  });

  test("marks an in-progress run as interrupted when the scheduler restarts", () => {
    const { MORNING_BRIEFING_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const {
      getScheduleRunRecords,
      recordScheduleRunStart,
      registerScheduleDefinitions,
    } = require("../src/utils/schedule-run-store");
    const started = new Date("2026-07-17T21:00:00.000Z");
    const restarted = new Date("2026-07-17T21:05:00.000Z");

    recordScheduleRunStart(MORNING_BRIEFING_SCHEDULE, started);
    registerScheduleDefinitions([MORNING_BRIEFING_SCHEDULE], restarted);

    expect(getScheduleRunRecords()[0]).toMatchObject({
      status: "failure",
      lastFailureAt: restarted.toISOString(),
      detail: expect.stringContaining("프로세스 재시작"),
    });
  });

  test("does not treat an invalid ledger as an empty ledger", () => {
    const { getScheduleRunRecords } = require("../src/utils/schedule-run-store");
    const { writeJson } = require("../src/utils/file-manager");
    stored = { jobs: { "morning-briefing": null } };

    expect(() => getScheduleRunRecords()).toThrow(
      "스케줄 실행 원장 형식이 올바르지 않습니다.",
    );
    expect(writeJson).not.toHaveBeenCalled();
  });
});

describe("20-minute X schedule", () => {
  test.each([
    ["2026-09-14T14:19:59Z", "2026-09-14T14:20:00.000Z"],
    ["2026-09-14T14:20:00Z", "2026-09-14T14:40:00.000Z"],
    ["2026-09-14T14:30:00Z", "2026-09-14T14:40:00.000Z"],
    ["2026-09-14T14:40:00Z", "2026-09-14T15:00:00.000Z"],
    ["2026-09-14T14:59:59Z", "2026-09-14T15:00:00.000Z"],
    ["2026-09-14T21:00:00Z", "2026-09-14T21:20:00.000Z"],
    ["2026-09-14T21:20:00Z", "2026-09-14T21:40:00.000Z"],
  ])("next run from %s", (from, expected) => {
    const { X_PROFILE_SCHEDULE } = require("../src/core/scheduler/schedule-definitions");
    const { getNextScheduleRunAt } = require("../src/utils/schedule-run-store");
    expect(getNextScheduleRunAt(X_PROFILE_SCHEDULE, new Date(from))).toBe(expected);
  });
});
