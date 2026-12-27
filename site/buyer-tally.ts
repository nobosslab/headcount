// Support an observed first visit without adding a tracking request or an identifier.
// One trial in one tab. A tab can vanish without a final event. Count starts separately.
const KEY = "headcount-trial-v1";
const names = ["started", "joining", "joined", "paying", "example setup", "payment", "paid", "waiting",
  "claim", "refund", "collected", "refunded", "closed", "stopped", "cancelled", "same exit", "tunnel failed"] as const;
type Stage = typeof names[number];
type Mode = "flap" | "four" | "invitation";
const fields = ["join", "pay", "automatic", "stops", "failed", "total"] as const;
export function tally(mode: Mode, storage: Pick<Storage, "getItem" | "setItem">, calls: { ok: boolean }[], show: (text: string) => void) {
  const count = { mode, stage: "started" as Stage, lastStop: "" as Stage | "", join: 0, pay: 0, automatic: 0, stops: 0, failed: 0, total: 0 };
  let local = true, seen = 0;
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? "null");
    if (saved?.mode === mode && names.includes(saved.stage) && fields.every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) {
      if (names.includes(saved.lastStop)) count.lastStop = saved.lastStop;
      for (const k of fields) count[k] = saved[k];
    }
  } catch { local = false; }
  const stage = (value: Stage) => {
    count.stage = value;
    for (; seen < calls.length; seen++) {
      count.total++;
      if (!calls[seen]!.ok) count.failed++;
    }
    try { storage.setItem(KEY, JSON.stringify(count)); } catch { local = false; }
    show([mode, value, count.join + " joining and " + count.pay + " paying tunnel attempts",
      count.automatic + " automatic retries", count.failed + " of " + count.total + " RPC trips failed",
      count.stops + " stops" + (count.lastStop ? " (last during " + count.lastStop + ")" : ""), local ? "this tab" : "this load only"].join(" · "));
  };
  stage("started");
  return {
    stage,
    flush: () => stage(count.stage),
    tunnel(role: "joining" | "paying", retry: number) {
      count[role === "joining" ? "join" : "pay"]++;
      if (retry > 0) count.automatic++;
      stage(role);
    },
    stop(e: any) {
      count.stops++;
      count.lastStop = count.stage;
      stage(e?.code === 4001 ? "cancelled" : e?.same ? "same exit" : e?.tunnel ? "tunnel failed" : "stopped");
    },
  };
}
