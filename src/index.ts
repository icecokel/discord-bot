import "dotenv/config";
import { initializeSchedulers } from "./core/scheduler";
import { ZeroColaOutbox } from "./utils/zerocola-outbox";
import { getEnabledScheduleDefinitions } from "./core/scheduler/schedule-definitions";

// Collection is independent of both chat services. The phone alone knows the Kakao destination.
const destination = new ZeroColaOutbox(process.env.ADMIN_ID || "");
initializeSchedulers(destination);
destination.ready();
console.log("[ZeroCola] ready schedules=" + getEnabledScheduleDefinitions().length);
