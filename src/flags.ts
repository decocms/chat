// Per-person feature flags, decided by the server. A flag is a list of emails here; an optional Worker var of the same
// name (comma-separated) replaces the list without a deploy of code.

/** The ws-me data flow (web/features/ws-me-dataflow, docs/content-rpc.md): only /realtime, content over POST /api/rpc.
 *  Gimenes tests it first. */
export const DATAFLOW_WSME = ["gimenes@deco.cx"];

export type FlagEnv = { DATAFLOW_WSME?: string };

/** Is the ws-me data flow on for this person? */
export function dataflowOn(env: FlagEnv, email: string) {
  const list = env.DATAFLOW_WSME?.trim() ? env.DATAFLOW_WSME.split(",").map((x) => x.trim().toLowerCase()) : DATAFLOW_WSME;
  return list.includes(email.trim().toLowerCase());
}
/** The flags the app reads from /api/me. */
export function flagsFor(env: FlagEnv, email: string) {
  return dataflowOn(env, email) ? { dataflow: "wsme" as const } : {};
}
