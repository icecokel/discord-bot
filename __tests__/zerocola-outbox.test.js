const files = new Map();
let usable = true;
jest.mock("../src/utils/file-manager", () => ({
  readJson: (key, fallback) => structuredClone(files.get(key) ?? fallback),
  writeJson: (key, value) => { if (!usable) return false; files.set(key,structuredClone(value)); return true; },
}));
const { ZeroColaOutbox, TOPICS } = require("../src/utils/zerocola-outbox");
const { loadNotificationQueue } = require("../src/utils/notification-queue-store");
const { runNotificationBatch, sendNotifications } = require("../src/utils/notification-batch");
const { SCHEDULE_DEFINITIONS } = require("../src/core/scheduler/schedule-definitions");
const { sendXNotifications } = require("../src/features/x-monitor/x-monitor-notifier");
const sink = new ZeroColaOutbox("123");
const out = () => files.get("zerocola-outbox.json");
const now = () => new Date("2027-01-01T01:00:00Z");
beforeEach(() => { files.clear(); usable=true; process.env.NOTIFICATION_QUIET_HOURS = "23-6"; });
afterEach(() => { process.env.NOTIFICATION_QUIET_HOURS = "off"; });

test("every enabled source has a topic and the startup notice needs no Discord login", () => {
  expect(Object.keys(TOPICS).sort()).toEqual(SCHEDULE_DEFINITIONS.map(s=>s.id).sort());
  sink.ready();
  expect(out().destination).toBe("zerocola");
  expect(out().quiet).toEqual([23,6]);
  expect(out().entries[0].kind).toBe("startup");
  expect(() => sink.publish("unexpected",[{ key:"abc",text:"x",kind:"jobs" }],"x",now())).toThrow();
});

test("coalesces the minute but keeps each original report, retaining stable ids on replay", async () => {
  await runNotificationBatch(sink, ["morning","jobs","actions","tomorrow"].map(topic =>
    send => send("123",[{ content: topic, topic }])), {now});
  expect(out().entries).toHaveLength(1);
  expect(out().entries[0].content).toBe("morning\n\njobs\n\nactions\n\ntomorrow");
  expect(out().reports.jobs.text).toBe("jobs");
  expect(loadNotificationQueue().entries).toHaveLength(0);
  const {id,keys} = out().entries[0];
  expect(sink.publish("123",[{key:keys[0],text:"morning",kind:"morning"}],"morning",now()).id).toBe(id);
  expect(out().entries).toHaveLength(1);
});

test("held alerts survive a failed handoff before retry and release",async () => {
  const send = () => sendNotifications(sink,"123",[{topic:"actions",content:"배포 실패"}],
    {now:()=>new Date("2027-01-01T14:00:00Z")});
  await send();
  expect(out()).toBeUndefined();
  usable=false;
  await runNotificationBatch(sink,[],{now:()=>new Date("2027-01-01T21:00:00Z")});
  expect(loadNotificationQueue().entries[0].attempts).toBe(1);
  usable=true;
  await runNotificationBatch(sink,[],{now:()=>new Date("2027-01-01T21:01:00Z")});
  expect(out().entries[0].content).toContain("야간");
  expect(out().entries[0].content).toContain("배포 실패");
  expect(out().entries[0].kind).toBe("actions");
  expect(loadNotificationQueue().entries).toHaveLength(0);
});

test("X commits progress only after durable handoff; long translations remain complete", async () => {
  const state={pending:[{id:"5",text:"original",textComplete:true,url:"https://x.com/thsottiaux/status/5",
    translatedText:"가".repeat(3600),observedAt:now().toISOString()}],notifiedIds:[]};
  const deliver=()=>sendXNotifications(sink,"123",state,now,0,(id,messages)=>
    sendNotifications(sink,id,messages.map(m=>({...m,topic:"x"})),{now}));
  usable=false;
  await expect(deliver()).rejects.toThrow();
  expect(state.pending).toHaveLength(1);
  usable=true;
  await deliver();
  expect(state.pending).toHaveLength(0);
  expect(state.notifiedIds).toEqual(["5"]);
  expect(out().entries.length).toBeGreaterThan(1);
  expect(out().entries.map(e=>e.content).join("").match(/가/g)).toHaveLength(3600);
  expect(state.deliveries.every(e=>e.destination==="zerocola")).toBe(true);
});

test("24 hours of KST ticks route exactly five schedules to the spool with no login", async () => {
  const { PrivateScheduler } = require("../src/core/scheduler/private-scheduler");
  const scheduler = new PrivateScheduler(sink);
  const original = ["ADMIN_ID","X_MONITOR_ENABLED","GITHUB_ACTIONS_MONITOR_ENABLED"].map(k=>[k,process.env[k]]);
  const restore = SCHEDULE_DEFINITIONS.map(def=>[def,def.run]);
  const log = jest.spyOn(console,"log").mockImplementation(()=>{});
  const actual = {};
  try {
    process.env.ADMIN_ID="123";
    process.env.X_MONITOR_ENABLED="true";
    process.env.GITHUB_ACTIONS_MONITOR_ENABLED="true";
    let minute=0;
    for (const def of SCHEDULE_DEFINITIONS) {
      actual[def.id]=[];
      def.run=async ({ownerId,send})=>{
        actual[def.id].push(minute);
        // One synthetic result per source. Other ticks should not emit anything.
        if (actual[def.id].length===1)
          await send(ownerId,[{content:def.label, ...(def.id==="x-profile" ? {delivery:"direct", eventKey:"x-first"} : {})}]);
        return {status:"success",detail:"fixture"};
      };
    }
    // Start at 06:00 KST. This covers the morning merge, quiet window and next 05:59.
    for (minute=0;minute<1440;minute++)
      await scheduler.runDueSchedules(new Date(Date.UTC(2027,0,1,21,minute)));
    expect(actual).toEqual({
      "morning-briefing":[0], "tomorrow-weather":[990], "job-postings":[60,420,780],
      "github-actions":Array.from({length:144},(_,i)=>10*i),
      "x-profile":Array.from({length:72},(_,i)=>20*i),
    });
    expect(Object.keys(out().reports).sort()).toEqual(["actions","jobs","morning","tomorrow","x"]);
    expect(out().entries).toHaveLength(3);
    expect(out().entries[0].content).toContain("아침 브리핑");
    expect(out().entries[0].content).toContain("GitHub Actions 감시");
    expect(out().entries[0].content).toContain("X 업데이트");
  } finally {
    for (const [def,fn] of restore) def.run=fn;
    for (const [key,value] of original) if (value===undefined) delete process.env[key]; else process.env[key]=value;
    log.mockRestore();
  }
});
