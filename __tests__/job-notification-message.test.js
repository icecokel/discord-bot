require("ts-node/register/transpile-only");

const {
  buildJobPostingNotificationChunks,
} = require("../src/features/job-monitor/job-notification-message");

describe("job posting notification message", () => {
  test("groups official job links by company", () => {
    const messages = buildJobPostingNotificationChunks([
      {
        id: "1",
        companyId: "naver",
        companyName: "네이버",
        title: "Backend [Platform] Engineer",
        url: "https://recruit.navercorp.com/rcrt/view.do?annoId=1",
      },
      {
        id: "2",
        companyId: "kakao",
        companyName: "카카오",
        title: "Frontend Engineer",
        url: "https://careers.kakao.com/jobs/P-2",
      },
    ]).map(({ content }) => content);

    expect(messages.join("\n")).toContain("새 채용공고 2건");
    expect(messages.join("\n")).toContain("**네이버**");
    expect(messages.join("\n")).toContain(
      "[Backend \\[Platform\\] Engineer](<https://recruit.navercorp.com/rcrt/view.do?annoId=1>)",
    );
    expect(messages.join("\n")).toContain("**카카오**");
  });

  test("keeps each sent chunk associated with its postings", () => {
    const postings = Array.from({ length: 40 }, (_, index) => ({
      id: String(index),
      companyId: "naver",
      companyName: "네이버",
      title: `매우 긴 채용공고 제목 ${index} ${"가".repeat(100)}`,
      url: `https://example.com/jobs/${index}`,
    }));

    const chunks = buildJobPostingNotificationChunks(postings);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap((chunk) => chunk.postings)).toEqual(postings);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(2000);
      for (const posting of chunk.postings) {
        expect(chunk.content).toContain(posting.url);
      }
    }
  });
});
