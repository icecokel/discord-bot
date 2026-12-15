import { escapeMarkdown } from "discord.js";
import type { LinkedInDigest } from "./linkedin-digest-analysis";

const SAFE_MESSAGE_LIMIT = 1_900;

const joinParts = (parts: string[]): string => parts.filter(Boolean).map((part) => escapeMarkdown(part)).join(" · ");

/** `title` opens the bold text that closes after the item count. */
const section = (title: string, items: { text: string; url?: string }[]): string[] =>
  items.map(({ text, url }, index) =>
    // <url> keeps Discord from expanding link previews.
    `${index === 0 ? `\n${title} ${items.length}**\n` : ""}${index + 1}. ${text}${url ? `\n<${url}>` : ""}`);

/** Returns no messages when there is nothing to read, so quiet days stay quiet. */
export const buildLinkedInDigestMessages = (digest: LinkedInDigest, now: Date = new Date()): string[] => {
  if (!digest.replies.length && !digest.jobs.length && !digest.posts.length) return [];
  const date = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(now);
  const { kindCounts } = digest;
  const rest = ([
    ["관심 밖 공고", digest.otherJobCount],
    ["1촌 신청", kindCounts.invitation],
    ["프로필 조회·검색", kindCounts.profile],
    ["알 수도 있는 사람", kindCounts.people],
    ["기타", kindCounts.other],
  ] as [string, number][]).filter(([, count]) => count > 0).map(([label, count]) => `${label} ${count}`);

  const blocks = [
    ...section("💬 **답장할 것", digest.replies.map(({ from, summary, url }) =>
      ({ text: `**${escapeMarkdown(from)}** - ${escapeMarkdown(summary)}`, url }))),
    ...section("📌 **볼 만한 공고", digest.jobs.map(({ company, title, location, url }) =>
      ({ text: joinParts([company, title, location]), url }))),
    ...section("💡 **읽을 만한 글", digest.posts.map(({ author, summary, url }) =>
      ({ text: `${author ? `${escapeMarkdown(author)} - ` : ""}${escapeMarkdown(summary)}`, url }))),
    ...(rest.length ? [`\n👥 그 외: ${rest.join(" · ")}`] : []),
  ];

  const messages: string[] = [];
  let current = `🔗 **링크드인 하루 정리** · ${date} · 메일 ${digest.mailCount}통`;
  for (const block of blocks) {
    if (`${current}\n${block}`.length > SAFE_MESSAGE_LIMIT) {
      messages.push(current);
      current = block.trimStart();
    } else {
      current = `${current}\n${block}`;
    }
  }
  messages.push(current);
  return messages;
};
