import { readJson, writeJson } from "./file-manager";

const FILE_NAME = "schedule-run-history.json";
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export interface ScheduleInfo {
  /** 실행 원장의 키다. 바꾸면 이전 실행 기록과 끊긴다. */
  id: string;
  label: string;
  /** 실행 시각(KST). hours와 minutes를 조합한 모든 시각에 실행한다. */
  hours: readonly number[];
  minutes: readonly number[];
}

export type ScheduleRunStatus =
  | "never"
  | "running"
  | "success"
  | "partial"
  | "failure";

export interface ScheduleRunRecord {
  jobId: string;
  label: string;
  status: ScheduleRunStatus;
  lastAttemptAt?: string;
  lastCompletedAt?: string;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  nextRunAt: string;
  detail?: string;
}

interface ScheduleRunData {
  jobs: Partial<Record<string, ScheduleRunRecord>>;
}

const loadData = (): ScheduleRunData => {
  const data = readJson<ScheduleRunData>(FILE_NAME, { jobs: {} });
  if (
    !data ||
    typeof data !== "object" ||
    typeof data.jobs !== "object" ||
    data.jobs === null ||
    Array.isArray(data.jobs) ||
    Object.values(data.jobs).some(
      (record) =>
        !record ||
        typeof record !== "object" ||
        typeof record.jobId !== "string" ||
        typeof record.status !== "string",
    )
  ) {
    throw new Error("스케줄 실행 원장 형식이 올바르지 않습니다.");
  }
  return data;
};

const saveData = (data: ScheduleRunData): boolean => {
  const saved = writeJson(FILE_NAME, data);
  if (!saved) {
    console.error("[ScheduleRunStore] 실행 원장 저장에 실패했습니다.");
  }
  return saved;
};

export const getNextScheduleRunAt = (
  definition: Pick<ScheduleInfo, "hours" | "minutes">,
  from: Date = new Date(),
): string => {
  const kst = new Date(from.getTime() + KST_OFFSET_MS);
  const hours = [...definition.hours].sort((a, b) => a - b);
  const minutes = [...definition.minutes].sort((a, b) => a - b);

  for (const hour of hours) {
    for (const minute of minutes) {
      const candidateTime =
        Date.UTC(
          kst.getUTCFullYear(),
          kst.getUTCMonth(),
          kst.getUTCDate(),
          hour,
          minute,
        ) - KST_OFFSET_MS;
      if (candidateTime > from.getTime()) {
        return new Date(candidateTime).toISOString();
      }
    }
  }

  const nextDayTime =
    Date.UTC(
      kst.getUTCFullYear(),
      kst.getUTCMonth(),
      kst.getUTCDate() + 1,
      hours[0],
      minutes[0],
    ) - KST_OFFSET_MS;
  return new Date(nextDayTime).toISOString();
};

const createRecord = (
  definition: ScheduleInfo,
  now: Date,
): ScheduleRunRecord => ({
  jobId: definition.id,
  label: definition.label,
  status: "never",
  nextRunAt: getNextScheduleRunAt(definition, now),
});

const upsertDefinition = (
  data: ScheduleRunData,
  definition: ScheduleInfo,
  now: Date,
): ScheduleRunRecord => {
  const existing = data.jobs[definition.id];
  const record: ScheduleRunRecord = {
    ...(existing || createRecord(definition, now)),
    jobId: definition.id,
    label: definition.label,
    nextRunAt: getNextScheduleRunAt(definition, now),
  };
  data.jobs[definition.id] = record;
  return record;
};

export const registerScheduleDefinitions = (
  definitions: readonly ScheduleInfo[],
  now: Date = new Date(),
): boolean => {
  const data = loadData();
  for (const definition of definitions) {
    const record = upsertDefinition(data, definition, now);
    if (record.status === "running") {
      const interruptedAt = now.toISOString();
      data.jobs[definition.id] = {
        ...record,
        status: "failure",
        lastCompletedAt: interruptedAt,
        lastFailureAt: interruptedAt,
        detail: "프로세스 재시작으로 이전 실행이 중단된 것으로 추정됩니다.",
      };
    }
  }
  return saveData(data);
};

export const recordScheduleRunStart = (
  definition: ScheduleInfo,
  now: Date = new Date(),
): boolean => {
  const data = loadData();
  const record = upsertDefinition(data, definition, now);
  data.jobs[definition.id] = {
    ...record,
    status: "running",
    lastAttemptAt: now.toISOString(),
    detail: undefined,
  };
  return saveData(data);
};

export const recordScheduleRunCompletion = (
  definition: ScheduleInfo,
  status: "success" | "partial",
  detail: string | undefined,
  now: Date = new Date(),
): boolean => {
  const data = loadData();
  const record = upsertDefinition(data, definition, now);
  const completedAt = now.toISOString();
  data.jobs[definition.id] = {
    ...record,
    status,
    lastCompletedAt: completedAt,
    lastSuccessAt: completedAt,
    detail,
  };
  return saveData(data);
};

export const recordScheduleRunFailure = (
  definition: ScheduleInfo,
  detail: string,
  now: Date = new Date(),
): boolean => {
  const data = loadData();
  const record = upsertDefinition(data, definition, now);
  const completedAt = now.toISOString();
  data.jobs[definition.id] = {
    ...record,
    status: "failure",
    lastCompletedAt: completedAt,
    lastFailureAt: completedAt,
    detail,
  };
  return saveData(data);
};

export const getScheduleRunRecords = (): ScheduleRunRecord[] => {
  const data = loadData();
  return Object.values(data.jobs).filter(
    (record): record is ScheduleRunRecord => Boolean(record),
  );
};
