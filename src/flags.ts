// Per-person feature flags, decided by the server. A flag is a list of emails here; an optional Worker var of the same
// name (comma-separated) replaces the list without a deploy of code.

/** The ws-me data flow (web/features/ws-me-dataflow, docs/content-rpc.md): only /realtime, content over POST /api/rpc.
 *  Gimenes tests it first. */
export const DATAFLOW_WSME = ["gimenes@deco.cx"];

export type FlagEnv = { DATAFLOW_WSME?: string };

/** Is the ws-me data flow on for this person? */
export function dataflowOn(env: FlagEnv, email: string) {
  return dataflowPeople(env).has(email.trim().toLowerCase());
}
let parsed: { raw: string | undefined; set: Set<string> } | null = null;
/** The people with the flag on (built once per value of the var). Empty = nobody: callers skip all the work. */
export function dataflowPeople(env: FlagEnv): ReadonlySet<string> {
  if (parsed?.raw !== env.DATAFLOW_WSME || !parsed)
    parsed = {
      raw: env.DATAFLOW_WSME,
      set: new Set((env.DATAFLOW_WSME?.trim() ? env.DATAFLOW_WSME.split(",") : DATAFLOW_WSME).map((x) => x.trim().toLowerCase()).filter(Boolean)),
    };
  return parsed.set;
}
/** The flags the app reads from /api/me. */
export function flagsFor(env: FlagEnv, email: string) {
  return dataflowOn(env, email) ? { dataflow: "wsme" as const } : {};
}
