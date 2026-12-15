import { readJson, writeJson } from "./file-manager";

const FILE_NAME = "linkedin-digest-history.json";
// LinkedIn repeats the same posting for weeks; this covers months of five-a-day digests.
const MAX_SENT_REFS = 1_000;

export interface LinkedInDigestState {
  version: 1;
  /** Gmail receive time of the newest mail already covered by a digest. */
  lastReceivedAt: string;
  /** Job and post references already shown ("job:123", "post:activity:456"), oldest first. */
  sentRefs: string[];
}

export const loadLinkedInDigestState = (): LinkedInDigestState | null => {
  const missing = {};
  const data = readJson<LinkedInDigestState>(FILE_NAME, missing as LinkedInDigestState);
  if (data === missing) return null;
  if (
    !data ||
    data.version !== 1 ||
    typeof data.lastReceivedAt !== "string" ||
    !Number.isFinite(Date.parse(data.lastReceivedAt)) ||
    !Array.isArray(data.sentRefs) ||
    !data.sentRefs.every((ref) => typeof ref === "string")
  ) {
    throw new Error("링크드인 정리 이력 형식이 올바르지 않습니다.");
  }
  return data;
};

export const saveLinkedInDigestState = (state: LinkedInDigestState): void => {
  if (!writeJson(FILE_NAME, { ...state, sentRefs: state.sentRefs.slice(-MAX_SENT_REFS) })) {
    throw new Error("링크드인 정리 이력 저장에 실패했습니다.");
  }
};
