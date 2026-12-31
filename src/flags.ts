// Per-person feature flags, decided by the server. A Worker var of the same name changes a flag without a deploy of code.

/** The realtime data flow (web/features/ws-me-dataflow, docs/content-rpc.md): one /realtime socket per person, the
 *  content over POST /api/rpc. On for everyone (Gimenes, 2026-12-01). The Worker var `DATAFLOW_WSME`:
 *  - not set or empty: everyone;
 *  - `off`: nobody (the kill switch: the app goes back to the room socket /ws/:id);
 *  - emails, comma-separated: only these people (anything else, as `on`, is nobody). */
export type FlagEnv = {
  DATAFLOW_WSME?: string;
  NATIVE_CALLS?: string;
  PHONE_BOTTOM_BAR?: string;
  /** Local development's default person; never set in production. */
  DEV_EMAIL?: string;
};

/** Who has the data flow. `on` is false only when nobody has it: callers then skip all the work. */
export type Dataflow = { on: boolean; has(email: string): boolean };

const EVERYONE: Dataflow = { on: true, has: () => true };
const NOBODY: Dataflow = { on: false, has: () => false };
let parsed: { raw: string | undefined; flow: Dataflow } | null = null;
/** Built once per value of the var. */
export function dataflowPeople(env: FlagEnv): Dataflow {
  if (parsed && parsed.raw === env.DATAFLOW_WSME) return parsed.flow;
  const raw = env.DATAFLOW_WSME?.trim().toLowerCase() ?? "";
  let flow = EVERYONE;
  if (raw === "off") flow = NOBODY;
  else if (raw) {
    const set = new Set(
      raw
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x.includes("@")),
    );
    flow = set.size
      ? { on: true, has: (email) => set.has(email.trim().toLowerCase()) }
      : NOBODY;
  }
  parsed = { raw: env.DATAFLOW_WSME, flow };
  return flow;
}
/** Is the data flow on for this person? */
export function dataflowOn(env: FlagEnv, email: string) {
  return dataflowPeople(env).has(email);
}

/** Calls in the native desktop app (decocms/chat-desktop, phase 1). Off by default. The Worker var `NATIVE_CALLS`:
 *  - not set, empty or `off`: nobody (the default);
 *  - `on`: everyone;
 *  - emails, comma-separated: only these people (anything else is nobody). */
export const callsPeople = (env: FlagEnv) => peopleOf(env.NATIVE_CALLS);
const lists = new Map<string, (email: string) => boolean>();
/** Who a var of that form names. Built once per value. */
function peopleOf(value: string | undefined): (email: string) => boolean {
  const raw = value?.trim().toLowerCase() ?? "";
  const kept = lists.get(raw);
  if (kept) return kept;
  let has: (email: string) => boolean = NOBODY.has;
  if (raw === "on") has = EVERYONE.has;
  else if (raw && raw !== "off") {
    const set = new Set(
      raw
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x.includes("@")),
    );
    if (set.size) has = (email) => set.has(email.trim().toLowerCase());
  }
  lists.set(raw, has);
  return has;
}
/** The phone's one bar at the bottom of a room (web/features/phone-bar): sha256 of the lower-case email. This keeps the
 *  address out of the public source; it does not hide it from somebody who guesses it. For anybody whose use of the flag
 *  must stay private, use the Worker var (docs/agents_deliberate_decisions.md). */
const PHONE_BAR_PEOPLE: ReadonlySet<string> = new Set([
  "17e544ae26ffb24aa501f938832b3bd127c7580998cf4eaa5d775c59e32ae26a",
]);
const hashes = new Map<string, Promise<string>>();
function emailHash(email: string) {
  let kept = hashes.get(email);
  if (!kept) {
    // One entry per person the isolate serves: it starts again rather than grow without end.
    if (hashes.size > 5_000) hashes.clear();
    kept = crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(email))
      .then((sum) =>
        [...new Uint8Array(sum)]
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join(""),
      );
    hashes.set(email, kept);
  }
  return kept;
}
/** Who has the phone's bottom bar. `PHONE_BOTTOM_BAR` is a Worker secret: `wrangler secret put` works at once, and a
 *  deploy keeps it. A plain var of the dashboard goes away at the next deploy (wrangler.jsonc has no `keep_vars`).
 *  - not set or empty: the people of the list above, and DEV_EMAIL in local development;
 *  - `off`: nobody (the off switch, with no deploy of code);
 *  - `on`: everyone;
 *  - emails, comma-separated: only these people (anything else is nobody). */
export async function phoneBarOn(
  env: FlagEnv,
  email: string,
  people = PHONE_BAR_PEOPLE,
) {
  if (env.PHONE_BOTTOM_BAR?.trim())
    return peopleOf(env.PHONE_BOTTOM_BAR)(email);
  const who = email.trim().toLowerCase();
  if (!who) return false;
  if (who === env.DEV_EMAIL?.trim().toLowerCase()) return true;
  return people.has(await emailHash(who));
}
/** The flags the app reads from /api/me. `smart_inbox` is on for everyone since 2026-12-15 (Pamela, "Inbox novo para
 *  todos"): it stays in the answer for the native clients and the app versions still open that read it. `native_back`
 *  (the phone's pages) is on for everyone since 2026-12-23, and this app does not read it: it stays only for open tabs
 *  with an older app, which go back to the old phone pages without it. Remove it from 2027-01-15. */
export async function meFlags(env: FlagEnv, email: string) {
  return {
    ...flagsFor(env, email),
    ...((await phoneBarOn(env, email)) ? { phone_bar: true as const } : {}),
    native_back: true as const,
    smart_inbox: true as const,
  };
}
export function flagsFor(env: FlagEnv, email: string) {
  return {
    ...(dataflowOn(env, email) ? { dataflow: "wsme" as const } : {}),
    ...(callsPeople(env)(email) ? { calls: true as const } : {}),
  };
}
