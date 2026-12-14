// Per-person feature flags, decided by the server. A Worker var of the same name changes a flag without a deploy of code.

/** The realtime data flow (web/features/ws-me-dataflow, docs/content-rpc.md): one /realtime socket per person, the
 *  content over POST /api/rpc. On for everyone (Gimenes, 2026-12-01). The Worker var `DATAFLOW_WSME`:
 *  - not set or empty: everyone;
 *  - `off`: nobody (the kill switch: the app goes back to the room socket /ws/:id);
 *  - emails, comma-separated: only these people (anything else, as `on`, is nobody). */
export type FlagEnv = { DATAFLOW_WSME?: string; NATIVE_CALLS?: string; DEV_EMAIL?: string };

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
let calls: { raw: string | undefined; has: (email: string) => boolean } | null = null;
/** Built once per value of the var. */
export function callsPeople(env: FlagEnv): (email: string) => boolean {
  if (calls && calls.raw === env.NATIVE_CALLS) return calls.has;
  const raw = env.NATIVE_CALLS?.trim().toLowerCase() ?? "";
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
  calls = { raw: env.NATIVE_CALLS, has };
  return has;
}
/** The smart Inbox (src/smartInbox.ts), off by default: the SHA-256 (hex) of the lower-case email of each person who
 *  has it. This repository is public, so an email is not written here. */
const SMART_INBOX_PEOPLE: ReadonlySet<string> = new Set([
  "e20837e48fc810e9f6267c9a7e385033c347961310a17fe82038017ab2a3c124",
  "6869abbe0c8d44e0b359e1c68d23b0ebbfc9695fad725799cb769c4b286988fa",
  "3e0b5307d484c06760647196f4b3aad552ac300aeac4f4c608604e9089e81491",
]);
/** Does this person have the smart Inbox? On local development the DEV_EMAIL person has it too (never in production). */
export async function smartInboxOn(
  env: FlagEnv,
  email: string,
  people: ReadonlySet<string> = SMART_INBOX_PEOPLE,
) {
  const who = email.trim().toLowerCase();
  if (who && who === env.DEV_EMAIL?.trim().toLowerCase()) return true;
  const sum = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(who)),
  );
  return people.has(
    [...sum].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
}
/** The flags the app reads from /api/me. */
export async function meFlags(env: FlagEnv, email: string) {
  return {
    ...flagsFor(env, email),
    ...((await smartInboxOn(env, email))
      ? { smart_inbox: true as const }
      : {}),
  };
}
export function flagsFor(env: FlagEnv, email: string) {
  return {
    ...(dataflowOn(env, email) ? { dataflow: "wsme" as const } : {}),
    ...(callsPeople(env)(email) ? { calls: true as const } : {}),
  };
}
