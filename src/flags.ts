// Per-person feature flags, decided by the server. A Worker var of the same name changes a flag without a deploy of code.

/** The realtime data flow (web/features/ws-me-dataflow, docs/content-rpc.md): one /realtime socket per person, the
 *  content over POST /api/rpc. On for everyone (Gimenes, 2026-12-01). The Worker var `DATAFLOW_WSME`:
 *  - not set or empty: everyone;
 *  - `off`: nobody (the kill switch: the app goes back to the room socket /ws/:id);
 *  - emails, comma-separated: only these people (anything else, as `on`, is nobody). */
export type FlagEnv = {
  DATAFLOW_WSME?: string;
  NATIVE_CALLS?: string;
  CHAT_CHANNEL?: string;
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
/** Who has the chat channel (src/chatChannel.ts): everyone since 2026-12-16 (Gimenes, the Retrô 2026 launch).
 *  `CHAT_CHANNEL` in the env replaces this (the tests use it; production sets none): `off` is the kill switch,
 *  or a comma-separated list of emails. */
export const chatChannelOn = (env: FlagEnv, email: string) =>
  env.CHAT_CHANNEL === undefined ? true : peopleOf(env.CHAT_CHANNEL)(email);
/** The flags the app reads from /api/me. `smart_inbox` is on for everyone since 2026-12-15 (Pamela, "Inbox novo para
 *  todos"): it stays in the answer for the native clients and the app versions still open that read it. */
export function meFlags(env: FlagEnv, email: string) {
  return { ...flagsFor(env, email), smart_inbox: true as const };
}
export function flagsFor(env: FlagEnv, email: string) {
  return {
    ...(dataflowOn(env, email) ? { dataflow: "wsme" as const } : {}),
    ...(callsPeople(env)(email) ? { calls: true as const } : {}),
  };
}
