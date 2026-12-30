// Message sends as the browsers saw them (web/features/composer/sendMetrics.ts writes the records, POST
// /api/metrics/sends stores each copy as a D1 `send` event). A request can fail before it reaches the Worker or the
// Book, so only the browser sees every failure. This file reads the records: the newest copy of each send, its phases,
// and the alert threshold. Browser-safe, no I/O.
import type { SendHealth, SendRecord } from "./schemas";

/** The D1 event name of a send record. */
export const SEND_EVENT = "send";
/** How long the app waits for the room's copy of a change before it shows "Tentar de novo" (web/features/optimistic). */
export const CONFIRM_MS = 10_000;
/** Alert: in the last 15 minutes, at least 20 sends and more than 5% bad (no answer, no copy in time, or retried). */
export const SEND_ALERT = {
  windowMs: 15 * 60_000,
  minSends: 20,
  maxBadPct: 5,
} as const;

/** The newest copy of each send (the highest `v`; on a tie, the later one in `records`). */
export function newestSends<T extends { rec: SendRecord }>(
  records: readonly T[],
): T[] {
  const by = new Map<string, T>();
  for (const row of records) {
    const prior = by.get(row.rec.sid);
    if (!prior || row.rec.v >= prior.rec.v) by.set(row.rec.sid, row);
  }
  return [...by.values()];
}

/** Nearest-rank quantile of the values (any order); null without values. */
export function quantile(values: readonly number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  ];
}

/** What went wrong with one send, if anything. A copy that came within CONFIRM_MS clears the command's trouble: the
 *  person saw the message arrive. */
export function sendTrouble(r: SendRecord) {
  const inTime = r.confirm_ms !== undefined && r.confirm_ms <= CONFIRM_MS;
  const noAnswer = !inTime && (r.rpc === "lost" || r.rpc === "pending");
  const noConfirm = !inTime && r.rpc === "ok";
  const retried = r.attempts > 1;
  return {
    noAnswer,
    noConfirm,
    retried,
    refused: r.rpc === "refused",
    bad: noAnswer || noConfirm || retried,
  };
}

/** The numbers of a window of sends (already the newest copy of each). */
export function sendHealth(
  records: readonly SendRecord[],
  from: string,
): SendHealth {
  const sends = records.filter(
    (r) => r.outcome !== "discarded" || r.attempts > 0,
  );
  let confirmed = 0,
    noAnswer = 0,
    noConfirm = 0,
    retried = 0,
    refused = 0,
    bad = 0;
  const rpc: number[] = [],
    copy: number[] = [],
    confirm: number[] = [];
  for (const r of sends) {
    const t = sendTrouble(r);
    if (r.outcome === "confirmed") confirmed++;
    if (t.noAnswer) noAnswer++;
    if (t.noConfirm) noConfirm++;
    if (t.retried) retried++;
    if (t.refused) refused++;
    if (t.bad) bad++;
    if ((r.rpc === "ok" || r.rpc === "refused") && r.rpc_ms !== undefined)
      rpc.push(r.rpc_ms);
    if (r.copy_ms !== undefined) copy.push(r.copy_ms);
    if (r.confirm_ms !== undefined) confirm.push(r.confirm_ms);
  }
  const q = (values: number[]) => ({
    p50: quantile(values, 0.5),
    p95: quantile(values, 0.95),
  });
  return {
    from,
    sends: sends.length,
    confirmed,
    no_answer: noAnswer,
    no_confirm: noConfirm,
    retried,
    refused,
    bad,
    bad_pct: sends.length ? Math.round((bad / sends.length) * 1000) / 10 : null,
    rpc_ms: q(rpc),
    copy_ms: q(copy),
    confirm_ms: q(confirm),
  };
}

const HOUR = 3_600_000;
/** Per UTC hour, for the `hours` hours up to `now` (oldest first). Each send goes in the hour of its newest copy. */
export function sendHours(
  rows: readonly { ts: number; rec: SendRecord }[],
  now: number,
  hours = 24,
): SendHealth[] {
  const first = Math.floor(now / HOUR) * HOUR - (hours - 1) * HOUR;
  const buckets = Array.from({ length: hours }, () => [] as SendRecord[]);
  for (const row of newestSends(rows)) {
    const i = Math.floor((row.ts - first) / HOUR);
    if (i >= 0 && i < hours) buckets[i].push(row.rec);
  }
  return buckets.map((recs, i) =>
    sendHealth(recs, new Date(first + i * HOUR).toISOString()),
  );
}

/** True when the window passes the alert threshold (SEND_ALERT). */
export function sendAlert(h: Pick<SendHealth, "sends" | "bad">): boolean {
  return (
    h.sends >= SEND_ALERT.minSends &&
    h.bad * 100 > SEND_ALERT.maxBadPct * h.sends
  );
}
