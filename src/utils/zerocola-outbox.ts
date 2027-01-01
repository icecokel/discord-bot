import type { Client, Message } from "discord.js";
import { randomUUID } from "node:crypto";
import { readJson, writeJson } from "./file-manager";
import { getQuietHoursWindow } from "./quiet-hours";
import { MAX_QUEUE_AGE_MS, MAX_QUEUE_ENTRIES } from "./notification-queue-store";

export type Destination = Client | ZeroColaOutbox;
export type Receipt = Pick<Message, "id" | "channelId"> & { destination?: "zerocola" };
export type Topic = "morning" | "tomorrow" | "jobs" | "actions" | "x" | "startup" | "batch";
export const TOPICS: Record<string, Topic> = {
  "morning-briefing": "morning", "tomorrow-weather": "tomorrow", "job-postings": "jobs",
  "github-actions": "actions", "x-profile": "x",
};

interface Part { key: string; kind: Topic; text: string }
interface Entry { id: string; at: number; kind: Topic; content: string; keys: string[] }
interface Outbox {
  version: 1;
  destination: "zerocola";
  quiet: [number, number] | null;
  entries: Entry[];
  reports: Partial<Record<Topic, { at: number; text: string }>>;
  dropped: number;
}

const FILE = "zerocola-outbox.json";
const load = (): Outbox => {
  const data = readJson<Outbox>(FILE, {
    version: 1, destination: "zerocola", quiet: null, entries: [], reports: {}, dropped: 0,
  });
  if (data.version !== 1 || data.destination !== "zerocola" || !data.reports ||
      !Array.isArray(data.entries) || !data.entries.every(e =>
        /^[1-9][0-9]*$/.test(e.id) && Number.isSafeInteger(e.at) &&
        typeof e.content === "string" && Array.isArray(e.keys))) {
    throw new Error("제로콜라 보관함 형식 오류");
  }
  return data;
};

/** One writer on OCI, read-only pull on the Mac. Retain a replay window even after
 * the local schedule queue is drained. A receipt here confirms only durable handoff.
 */
export class ZeroColaOutbox {
  constructor(private readonly owner: string) {
    if (!owner) throw new Error("ADMIN_ID 설정이 필요합니다.");
  }

  ready(): void {
    const content = "제로콜라 수집기가 켜졌어요. 정기 알림을 시작합니다.";
    this.publish(this.owner, [{ key: randomUUID(), kind: "startup", text: content }], content, new Date());
  }

  publish(owner: string, parts: Part[], content: string, now: Date): Receipt {
    if (owner !== this.owner || !parts.length || !content || content.length > 2000) {
      throw new Error("제로콜라 수신자 또는 메시지 오류");
    }
    const data = load();
    const at = Math.floor(now.getTime() / 1000);
    const window = getQuietHoursWindow();
    data.quiet = window ? [window.start, window.end] : null;
    const seen = new Map(data.entries.flatMap(e => e.keys.map(key => [key,e.id] as const)));
    const fresh = parts.filter(item => !seen.has(item.key));
    // channelId is the logical owner's spool id, not a Kakao room or a Discord channel.
    // Keep historical X records readable by the previous release in case of rollback.
    const receipt = (id: string): Receipt => ({ id, channelId: this.owner, destination: "zerocola" });
    if (!fresh.length) return receipt(seen.get(parts[0].key)!);
    const last = data.entries[data.entries.length - 1];
    const id = String(Math.max(now.getTime() * 1000, last ? Number(last.id) + 1 : 1));
    const kind = fresh.every(part => part.kind === fresh[0].kind) ? fresh[0].kind : "batch";
    data.entries.push({ id, kind, at, keys: fresh.map(item => item.key),
      content: fresh.length === parts.length ? content : fresh.map(item => item.text).join("\n\n") });
    for (const part of fresh) {
      if (part.kind === "batch" || part.kind === "startup") continue;
      const prior = data.reports[part.kind];
      const text = prior && prior.at === at ? prior.text + "\n\n" + part.text : part.text;
      data.reports[part.kind] = { at, text: text.slice(0, 16000) };
    }
    const retained = data.entries.filter(e => (at-e.at)*1000 <= MAX_QUEUE_AGE_MS);
    data.dropped += Math.max(0, retained.length - MAX_QUEUE_ENTRIES);
    data.entries = retained.slice(-MAX_QUEUE_ENTRIES);
    if (!writeJson(FILE, data)) throw new Error("제로콜라 보관함 기록 실패");
    return receipt(id);
  }
}
