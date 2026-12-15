import type { NotificationSender } from "../../utils/notification-batch";
import { loadLinkedInDigestState, saveLinkedInDigestState } from "../../utils/linkedin-digest-store";
import { describeGmailError, getGmailConfig } from "../gmail-monitor/gmail-monitor-service";
import { fetchGmailBodies, isLinkedInSender } from "../gmail-monitor/gmail-source";
import { analyzeLinkedInMails } from "./linkedin-digest-analysis";
import type { LinkedInDigest } from "./linkedin-digest-analysis";
import { buildLinkedInDigestMessages } from "./linkedin-digest-message";

const DAY_MS = 24 * 60 * 60 * 1000;
// After failures or downtime, catch up at most this far so a digest stays about recent days.
const MAX_LOOKBACK_MS = 3 * DAY_MS;
const MAX_MAILS_PER_RUN = 30;

export interface LinkedInDigestResult {
  status: "success" | "failure" | "skipped";
  detail: string;
}

// The 19:00 run and the admin command share one checkpoint; a single bot process is assumed.
let running = false;

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message.trim() ? error.message.slice(0, 120) : "알 수 없는 오류";

const runDigest = async (
  ownerId: string,
  send: NotificationSender,
  now: Date,
): Promise<LinkedInDigestResult> => {
  const config = getGmailConfig();
  if (!config) return { status: "failure", detail: "GMAIL_ADDRESS와 GMAIL_APP_PASSWORD 설정이 필요합니다." };

  const state = loadLinkedInDigestState();
  const since = state
    ? Math.max(Date.parse(state.lastReceivedAt), now.getTime() - MAX_LOOKBACK_MS)
    : now.getTime() - DAY_MS;
  let found: Awaited<ReturnType<typeof fetchGmailBodies>>;
  try {
    found = await fetchGmailBodies(config, `from:linkedin.com after:${Math.floor(since / 1000)}`, MAX_MAILS_PER_RUN);
  } catch (error) {
    return { status: "failure", detail: describeGmailError(error) };
  }
  // Gmail's "after:" is inclusive and "from:" also matches display names.
  const mails = found.messages.filter((message) =>
    isLinkedInSender(message.from) && message.receivedAt && Date.parse(message.receivedAt) > since);
  if (!mails.length) return { status: "success", detail: "새 링크드인 메일 없음" };

  const sentRefs = state?.sentRefs || [];
  let digest: LinkedInDigest;
  try {
    digest = await analyzeLinkedInMails(mails, new Set(sentRefs));
  } catch (error) {
    return { status: "failure", detail: `메일 ${mails.length}통 · 정리 실패(다음 실행 때 재시도): ${errorMessage(error)}` };
  }

  const complete = (): void => saveLinkedInDigestState({
    version: 1,
    lastReceivedAt: new Date(Math.max(...mails.map((mail) => Date.parse(mail.receivedAt!)))).toISOString(),
    sentRefs: [...sentRefs, ...digest.jobs.map((job) => job.ref), ...digest.posts.map((post) => post.ref)],
  });
  const skipped = found.omittedCount ? ` · 오래된 ${found.omittedCount}통 생략` : "";
  const messages = buildLinkedInDigestMessages(digest, now);
  if (!messages.length) {
    complete();
    return { status: "success", detail: `메일 ${mails.length}통 · 볼 만한 내용 없음${skipped}` };
  }

  try {
    await send(ownerId, messages.map((content, index) => ({
      content,
      // Messages are queued together, so the last one marks the whole digest as done.
      ...(index === messages.length - 1 ? { onSent: complete } : {}),
    })));
  } catch (error) {
    return { status: "failure", detail: `DM 전송 또는 이력 저장 실패: ${errorMessage(error)}` };
  }
  return {
    status: "success",
    detail: `메일 ${mails.length}통 정리 · 답장 ${digest.replies.length} · 공고 ${digest.jobs.length} · 글 ${digest.posts.length}${skipped}`,
  };
};

export const sendLinkedInDigest = async (
  ownerId: string | undefined,
  send: NotificationSender,
  now: () => Date = () => new Date(),
): Promise<LinkedInDigestResult> => {
  if (!ownerId) return { status: "failure", detail: "ADMIN_ID가 설정되지 않았습니다." };
  if (running) return { status: "skipped", detail: "링크드인 정리가 이미 실행 중입니다." };
  running = true;
  try {
    return await runDigest(ownerId, send, now());
  } catch (error) {
    return { status: "failure", detail: errorMessage(error) };
  } finally {
    running = false;
  }
};
