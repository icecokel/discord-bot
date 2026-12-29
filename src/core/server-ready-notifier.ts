import { Client } from "discord.js";

const READY_MESSAGE = "봇이 켜졌습니다. 알림을 시작합니다.";

export const notifyServerReady = async (
  client: Pick<Client, "user" | "users">,
  adminId: string | undefined = process.env.ADMIN_ID,
): Promise<void> => {
  if (!adminId) return;

  try {
    const adminUser = await client.users.fetch(adminId);
    await adminUser.send(READY_MESSAGE);
    console.log(
      `[ServerReadyNotifier] 준비 알림 전송 완료 (${client.user?.tag || "unknown bot"})`,
    );
  } catch (error: any) {
    console.error(
      "[ServerReadyNotifier] 준비 알림 전송 실패:",
      error.message,
    );
  }
};
