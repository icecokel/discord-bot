const { COMPANY_JOB_SOURCES } = require("../src/features/job-monitor/company-job-sources");
const { SCHEDULE_DEFINITIONS } = require("../src/core/scheduler/schedule-definitions");

// Both ids are keys in production state files, so a duplicate would merge two histories.
test.each([
  ["schedule", SCHEDULE_DEFINITIONS],
  ["company", COMPANY_JOB_SOURCES],
])("%s ids are unique", (_name, definitions) => {
  const ids = definitions.map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("every schedule has a valid KST run time", () => {
  for (const { hours, minutes } of SCHEDULE_DEFINITIONS) {
    expect(hours.length).toBeGreaterThan(0);
    expect(minutes.length).toBeGreaterThan(0);
    expect(hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23)).toBe(true);
    expect(minutes.every((minute) => Number.isInteger(minute) && minute >= 0 && minute <= 59)).toBe(true);
  }
});
