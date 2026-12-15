/**
 * /관리자 데이터 - 저장된 데이터 열람
 */

import { ChannelType, EmbedBuilder, Message } from "discord.js";
import { registerAdminCommand } from "../../../core/admin-middleware";
import { readJson } from "../../../utils/file-manager";

interface JobMonitorHistory {
  companies?: Record<
    string,
    {
      seenIds?: string[];
      lastCheckedAt?: string;
      lastPostingCount?: number;
    }
  >;
}

const EMBED_FIELD_VALUE_LIMIT = 1000;
const JOB_COMPANY_NAMES: Record<string, string> = {
  naver: "네이버",
  kakao: "카카오",
  toss: "토스",
  daangn: "당근",
  woowahan: "우아한형제들",
  line: "LINE",
  coupang: "쿠팡",
  musinsa: "무신사",
  bucketplace: "오늘의집",
  kurly: "컬리",
  kakaobank: "카카오뱅크",
  dunamu: "두나무",
  hyperconnect: "하이퍼커넥트",
  sendbird: "센드버드",
  moloco: "몰로코",
  kakaostyle: "카카오스타일",
  ably: "에이블리",
};

const truncateForEmbed = (value: string): string => {
  if (value.length <= EMBED_FIELD_VALUE_LIMIT) return value;
  return value.slice(0, EMBED_FIELD_VALUE_LIMIT) + "\n...";
};

/**
 * 데이터 명령어 핸들러
 */
const handleData = async (message: Message) => {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("📊 저장된 데이터 현황")
    .setTimestamp();

  // 1. job-monitor-history.json
  const jobHistory = readJson<JobMonitorHistory>("job-monitor-history.json", {
    companies: {},
  });
  const jobCompanies = Object.entries(jobHistory.companies || {});
  embed.addFields({
    name: "💼 채용공고 감시 (job-monitor-history.json)",
    value:
      jobCompanies.length > 0
        ? jobCompanies
            .map(([companyId, state]) => {
              const companyName = JOB_COMPANY_NAMES[companyId] || companyId;
              const checkedAt = state.lastCheckedAt || "확인 전";
              return `• **${companyName}**: 현재 ${state.lastPostingCount || 0}건 · 확인 ${checkedAt}`;
            })
            .join("\n")
        : "기준선 생성 전",
    inline: false,
  });

  // 2. 참여 중인 서버 목록
  const guilds = message.client.guilds.cache;
  if (guilds.size > 0) {
    const totalMembers = guilds.reduce((sum, guild) => sum + guild.memberCount, 0);
    const guildDetails = guilds
      .map((guild) => {
        const textChannels = guild.channels.cache.filter(
          (channel) => channel.type === ChannelType.GuildText,
        );
        return (
          `• **${guild.name}**\n` +
          `서버ID: \`${guild.id}\` | 인원: 👤 ${guild.memberCount}명 | 텍스트채널: ${textChannels.size}개`
        );
      })
      .join("\n\n");

    embed.addFields({
      name: "🏰 참여 중인 서버 현황",
      value: truncateForEmbed(
        `총 **${guilds.size}**개 서버 | 총 인원: **${totalMembers}**명\n` +
          "(아래는 서버 ID와 텍스트 채널 수)\n\n" +
          guildDetails,
      ),
      inline: false,
    });
  } else {
    embed.addFields({
      name: "🏰 참여 중인 서버 현황",
      value: "참여 중인 서버가 없습니다.",
      inline: false,
    });
  }

  await message.reply({ embeds: [embed] });
};

// 명령어 등록
registerAdminCommand("데이터", handleData, "데이터 확인");

export { handleData };
