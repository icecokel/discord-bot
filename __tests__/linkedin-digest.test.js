const mockGenerate = jest.fn();
const mockFetchBodies = jest.fn();
const mockLoad = jest.fn();
const mockSave = jest.fn();
jest.mock("../src/core/ai", () => ({
  aiService: { generateTextWithProviderOnly: (...args) => mockGenerate(...args) },
}));
jest.mock("../src/features/gmail-monitor/gmail-source", () => ({
  ...jest.requireActual("../src/features/gmail-monitor/gmail-source"),
  fetchGmailBodies: (...args) => mockFetchBodies(...args),
}));
jest.mock("../src/utils/linkedin-digest-store", () => ({
  loadLinkedInDigestState: () => mockLoad(),
  saveLinkedInDigestState: (state) => mockSave(state),
}));

const { analyzeLinkedInMails, compactLinkedInBody } = require("../src/features/linkedin-digest/linkedin-digest-analysis");
const { buildLinkedInDigestMessages } = require("../src/features/linkedin-digest/linkedin-digest-message");
const { sendLinkedInDigest } = require("../src/features/linkedin-digest/linkedin-digest-service");

const NOW = new Date("2026-12-16T10:00:00Z"); // 19:00 KST
const clock = () => NOW;
const JOB = (id) => `https://www.linkedin.com/comm/jobs/view/${id}/?trackingId=abc%3D`;
const mail = (uid, body = "", extra = {}) => ({
  uid, subject: `메일 ${uid}`, from: "LinkedIn <jobalerts-noreply@linkedin.com>", body,
  receivedAt: `2026-12-16T0${uid}:00:00.000Z`, url: `https://mail.google.com/mail/u/me/#all/${uid}`, ...extra,
});
const answer = (value) => mockGenerate.mockResolvedValue({
  text: JSON.stringify({ mails: [], replies: [], jobs: [], posts: [], ...value }),
});
const job = (id, title = `Frontend ${id}`, company = "회사") => ({ ref: `job:${id}`, company, title, location: "서울" });

const ENV_KEYS = ["GMAIL_ADDRESS", "GMAIL_APP_PASSWORD"];
const previousEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
let send;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.GMAIL_ADDRESS = "me@gmail.com";
  process.env.GMAIL_APP_PASSWORD = "app-password";
  mockLoad.mockReturnValue(null);
  send = jest.fn(async (_owner, messages) => messages.forEach((message) => message.onSent?.(undefined, message.content)));
});
afterAll(() => {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
});

test("compacts a mail body: short references, no tracking links, no footer", () => {
  const body = [
    "Frontend Engineer", "회사", `채용공고 보기: ${JOB(111)}`, "---------------------------------------------------------",
    `Backend\n채용공고 보기: ${JOB(222)}`,
    "누군가 올림: 글\n댓글:https://www.linkedin.com/comm/feed/update/activity:333?lipi=x",
    "더보기: https://www.linkedin.com/comm/feed/update/urn:li:ugcPost:444?x=1",
    "1촌 맺기https://www.linkedin.com/comm/mynetwork/send-invite/x?y=1",
    "", "----------------------------------------", "", "홍길동님에게 발송된 이메일입니다(개발자).", "수신 거부",
  ].join("\n");
  const text = compactLinkedInBody(body, new Set(["job:222"]));
  expect(text).toContain("채용공고 보기: [job:111]");
  expect(text).toContain("채용공고 보기: [already sent]");
  expect(text).toContain("댓글: [post:activity:333]");
  expect(text).toContain("[post:ugcPost:444]");
  expect(text).not.toMatch(/https?:|홍길동|수신 거부/);
});

test("keeps only references found in the mails and merges duplicate postings", async () => {
  answer({
    mails: [{ uid: 1, kind: "jobs" }, { uid: 2, kind: "people" }],
    jobs: [job(11, "Frontend"), job(12, "Frontend"), job(99, "지어낸 공고"), job(13, "Product Engineer")],
    posts: [{ ref: "post:activity:77", author: "A", summary: "없는 글" }],
    replies: [{ uid: 999, from: "없는 사람", summary: "없는 메일" }],
  });
  const digest = await analyzeLinkedInMails([
    mail(1, [11, 12, 13, 14].map(JOB).join("\n")), mail(2), mail(3),
  ], new Set());
  expect(digest.jobs.map(({ ref, url }) => [ref, url])).toEqual([
    ["job:11", "https://www.linkedin.com/jobs/view/11"], ["job:13", "https://www.linkedin.com/jobs/view/13"],
  ]);
  expect(digest.posts).toEqual([]);
  expect(digest.replies).toEqual([]);
  expect(digest.otherJobCount).toBe(2);
  // Mail 3 was left out of the answer, so it still counts as "other".
  expect(digest.kindCounts).toMatchObject({ jobs: 1, people: 1, other: 1 });
});

test("formats replies, jobs and posts, and splits long digests", () => {
  const kindCounts = { message: 1, invitation: 3, jobs: 1, feed: 1, people: 0, profile: 2, other: 0 };
  const digest = {
    mailCount: 8, otherJobCount: 7, kindCounts,
    replies: [{ from: "김리크 (A사)", summary: "*포지션* 제안", url: "https://mail.google.com/x" }],
    jobs: [{ ref: "job:1", company: "B사", title: "Frontend", location: "", url: "https://www.linkedin.com/jobs/view/1" }],
    posts: [{ ref: "post:activity:2", author: "이글", summary: "좋은 글", url: "https://www.linkedin.com/feed/update/urn:li:activity:2" }],
  };
  const [content] = buildLinkedInDigestMessages(digest, NOW);
  expect(content).toContain("🔗 **링크드인 하루 정리** · 12. 16. (수) · 메일 8통");
  expect(content).toContain("💬 **답장할 것 1**\n1. **김리크 (A사)** - \\*포지션\\* 제안\n<https://mail.google.com/x>");
  expect(content).toContain("📌 **볼 만한 공고 1**\n1. B사 · Frontend\n<https://www.linkedin.com/jobs/view/1>");
  expect(content).toContain("💡 **읽을 만한 글 1**\n1. 이글 - 좋은 글");
  expect(content).toContain("👥 그 외: 관심 밖 공고 7 · 1촌 신청 3 · 프로필 조회·검색 2");

  expect(buildLinkedInDigestMessages({ ...digest, replies: [], jobs: [], posts: [] }, NOW)).toEqual([]);
  const long = buildLinkedInDigestMessages({
    ...digest, replies: Array.from({ length: 10 }, (_, i) => ({ from: `${i}`.repeat(80), summary: "가".repeat(120), url: "https://mail.google.com/x" })),
  }, NOW);
  expect(long.length).toBeGreaterThan(1);
  expect(long.every((message) => message.length <= 1_900)).toBe(true);
});

test("first run covers the last 24 hours and remembers what was sent", async () => {
  mockFetchBodies.mockResolvedValue({ messages: [mail(1, JOB(11)), mail(2, JOB(12))], omittedCount: 0 });
  answer({ jobs: [job(11)] });
  const result = await sendLinkedInDigest("123", send, clock);
  expect(result).toEqual({ status: "success", detail: "메일 2통 정리 · 답장 0 · 공고 1 · 글 0" });
  expect(mockFetchBodies.mock.calls[0][1]).toBe(`from:linkedin.com after:${NOW.getTime() / 1000 - 86_400}`);
  expect(send.mock.calls[0][0]).toBe("123");
  expect(mockSave).toHaveBeenCalledWith({ version: 1, lastReceivedAt: "2026-12-16T02:00:00.000Z", sentRefs: ["job:11"] });
});

test("continues after the last covered mail and ignores other senders", async () => {
  mockLoad.mockReturnValue({ version: 1, lastReceivedAt: "2026-12-16T01:00:00.000Z", sentRefs: ["job:11"] });
  mockFetchBodies.mockResolvedValue({ omittedCount: 0, messages: [
    mail(1), mail(2, `${JOB(11)}\n${JOB(12)}`), mail(3, "", { from: "LinkedIn <a@wanted.co.kr>" }),
  ] });
  answer({ jobs: [job(11), job(12)] });
  await sendLinkedInDigest("123", send, clock);
  expect(JSON.parse(mockGenerate.mock.calls[0][1]).mails.map(({ uid }) => uid)).toEqual([2]);
  expect(send.mock.calls[0][1][0].content).not.toContain("jobs/view/11");
  expect(mockSave).toHaveBeenCalledWith({ version: 1, lastReceivedAt: "2026-12-16T02:00:00.000Z", sentRefs: ["job:11", "job:12"] });
});

test("sends nothing on quiet days but moves on", async () => {
  mockFetchBodies.mockResolvedValue({ messages: [mail(1)], omittedCount: 0 });
  answer({ mails: [{ uid: 1, kind: "people" }] });
  expect(await sendLinkedInDigest("123", send, clock)).toEqual({ status: "success", detail: "메일 1통 · 볼 만한 내용 없음" });
  expect(mockSave).toHaveBeenCalledTimes(1);

  mockFetchBodies.mockResolvedValue({ messages: [], omittedCount: 0 });
  expect(await sendLinkedInDigest("123", send, clock)).toEqual({ status: "success", detail: "새 링크드인 메일 없음" });
  expect(mockGenerate).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
});

test("keeps the checkpoint when Gmail, Claude or the queue fails", async () => {
  mockFetchBodies.mockRejectedValueOnce(Object.assign(new Error("me@gmail.com"), { authenticationFailed: true }));
  expect((await sendLinkedInDigest("123", send, clock)).detail).toContain("Gmail 로그인 실패");

  mockFetchBodies.mockResolvedValue({ messages: [mail(1, JOB(11))], omittedCount: 0 });
  mockGenerate.mockRejectedValueOnce(new Error("Claude 응답 시간이 초과되었습니다."));
  expect(await sendLinkedInDigest("123", send, clock)).toMatchObject({ status: "failure", detail: expect.stringContaining("다음 실행 때 재시도") });

  answer({ jobs: [job(11)] });
  send.mockRejectedValueOnce(new Error("알림 큐 저장에 실패했습니다."));
  expect((await sendLinkedInDigest("123", send, clock)).status).toBe("failure");
  expect(mockSave).not.toHaveBeenCalled();
});
