jest.mock("../src/utils/schedule-run-store", () => ({
  recordScheduleRunStart: jest.fn(() => true),
  recordScheduleRunCompletion: jest.fn(() => true),
  recordScheduleRunFailure: jest.fn(() => true),
}));
const ledger = require("../src/utils/schedule-run-store");
const { runSchedule } = require("../src/core/scheduler/schedule-runner");

const context = { client: {}, ownerId: "admin", send: jest.fn() };
const schedule = (run) => ({ id: "x-profile", label: "X 업데이트", hours: [0], minutes: [0], run });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

test("skips a run while the previous one is still going, then allows the next", async () => {
  let finish;
  const run = jest.fn(() => new Promise((resolve) => { finish = resolve; }));
  const definition = schedule(run);
  const first = runSchedule(definition, context);

  await expect(runSchedule(definition, context)).resolves.toEqual({
    status: "skipped",
    detail: "X 업데이트 작업이 이미 실행 중입니다.",
  });
  expect(run).toHaveBeenCalledTimes(1);
  expect(ledger.recordScheduleRunStart).toHaveBeenCalledTimes(1);

  finish({ status: "success", detail: "전송 0건" });
  await expect(first).resolves.toEqual({ status: "success", detail: "전송 0건" });
  expect(ledger.recordScheduleRunCompletion).toHaveBeenCalledWith(definition, "success", "전송 0건");

  run.mockResolvedValue({ status: "success", detail: "전송 1건" });
  await expect(runSchedule(definition, context)).resolves.toMatchObject({ status: "success" });
});
