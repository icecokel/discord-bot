export const buildMorningBriefingContent = (
  weatherLine: string,
  serverHealthLine?: string,
  unavailableSections: string[] = [],
): string => {
  if (!serverHealthLine && unavailableSections.length === 0) return weatherLine;

  const lines = [
    "☀️ 아침 브리핑",
    weatherLine,
  ];

  if (serverHealthLine) {
    lines.push(serverHealthLine);
  }

  if (unavailableSections.length > 0) {
    lines.push(`⚠️ 일부 정보 확인 실패: ${unavailableSections.join(", ")}`);
  }

  return lines.join("\n");
};
