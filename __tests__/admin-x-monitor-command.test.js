const mockRun = jest.fn();
const mockRegister = jest.fn();
jest.mock("../src/features/x-monitor/x-monitor-service", () => ({ runXMonitor: (...args) => mockRun(...args) }));
jest.mock("../src/core/admin-middleware", () => ({ registerAdminCommand: (...args) => mockRegister(...args) }));
jest.mock("../src/utils/schedule-run-store", () => ({
  recordScheduleRunStart: jest.fn(() => true),
  recordScheduleRunCompletion: jest.fn(() => true),
  recordScheduleRunFailure: jest.fn(() => true),
}));
const ledger = require("../src/utils/schedule-run-store");
const { handleXMonitor } = require("../src/features/admin/commands/admin-x-monitor");

const previous = process.env.X_MONITOR_ENABLED;
beforeEach(() => {
  mockRun.mockReset();
  Object.values(ledger).forEach((write) => write.mockClear());
  process.env.X_MONITOR_ENABLED = "true";
});
afterAll(() => {
  if (previous === undefined) delete process.env.X_MONITOR_ENABLED;
  else process.env.X_MONITOR_ENABLED = previous;
});

test("a manual check runs the scheduled X job and is recorded in the same ledger", async () => {
  expect(mockRegister).toHaveBeenCalledWith("X확인", handleXMonitor, expect.any(String));
  const client = {};
  const reply = jest.fn();
  mockRun.mockResolvedValue({ status: "success", detail: "야간 보류 2건 · 06:00 발송 예정" });
  await handleXMonitor({ client, reply });
  expect(mockRun).toHaveBeenCalledWith(client, undefined, expect.any(Function));
  expect(reply).toHaveBeenCalledWith({ content: "야간 보류 2건 · 06:00 발송 예정", allowedMentions: { parse: [] } });
  expect(ledger.recordScheduleRunCompletion).toHaveBeenCalledWith(
    expect.objectContaining({ id: "x-profile" }), "success", "야간 보류 2건 · 06:00 발송 예정",
  );
});

test("an overlapping check is skipped without touching the ledger", async () => {
  let finish;
  mockRun.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const first = handleXMonitor({ client: {}, reply: jest.fn() });
  const reply = jest.fn();
  await handleXMonitor({ client: {}, reply });
  expect(reply.mock.calls[0][0].content).toContain("이미 실행 중");
  expect(mockRun).toHaveBeenCalledTimes(1);
  expect(ledger.recordScheduleRunStart).toHaveBeenCalledTimes(1);
  finish({ status: "success", detail: "전송 0건" });
  await first;
});

test("a disabled monitor neither runs nor writes to the ledger", async () => {
  delete process.env.X_MONITOR_ENABLED;
  const reply = jest.fn();
  await handleXMonitor({ client: {}, reply });
  expect(reply.mock.calls[0][0].content).toContain("X_MONITOR_ENABLED=true");
  expect(mockRun).not.toHaveBeenCalled();
  expect(ledger.recordScheduleRunStart).not.toHaveBeenCalled();
});
