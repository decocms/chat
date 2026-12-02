// The per-person /mcp cap (epic fd428278): one machine's runaway listener made ~1100 calls a minute. Neither the
// rate limit binding nor a count per isolate held it: its requests spread over many isolates. So isolates report
// every call to the person's DO (src/person.ts /mcp-count), which keeps the one sliding window; when it says over,
// the isolate refuses that person for a minute.
export const MCP_CAP = 300;
// 1: every call is reported. Batches of 5 let a person spread over many isolates through without a single report
// (330 calls from one account in 3 s, and the runaway's ~1100 a minute, all passed in production, Dec 2026).
export const CAP_BATCH = 1;

export type Window = { at: number; n: number; prev: number };

/** Adds n calls at `now` to a sliding 60 s window (the previous minute weighted by its overlap) and says whether the
 *  window is over the cap. */
export function slide(w: Window | undefined, now: number, n: number, cap = MCP_CAP): { w: Window; over: boolean } {
  if (!w || now - w.at >= 120_000) w = { at: now, n: 0, prev: 0 };
  else if (now - w.at >= 60_000) w = { at: w.at + 60_000, n: 0, prev: w.n };
  w.n += n;
  return { w, over: w.prev * (1 - (now - w.at) / 60_000) + w.n > cap };
}

// Cost: one small DO request per /mcp call (in memory, no storage); a blocked isolate stops asking for a minute.
const local = new Map<string, { pending: number; blockedUntil: number; at: number }>();
/** True when this person is over the cap: counted here, decided by their DO every CAP_BATCH calls. */
export async function overCap(report: (n: number) => Promise<boolean>, key: string, now = Date.now()) {
  if (local.size > 5000) for (const [k, c] of local) if (c.blockedUntil < now && now - c.at > 120_000) local.delete(k);
  let c = local.get(key);
  if (!c) local.set(key, (c = { pending: 0, blockedUntil: 0, at: now }));
  c.at = now;
  if (c.blockedUntil > now) return true;
  if (++c.pending < CAP_BATCH) return false;
  const n = c.pending;
  c.pending = 0;
  if (!(await report(n).catch(() => false))) return false;
  c.blockedUntil = Math.max(c.blockedUntil, now + 60_000);
  return true;
}
