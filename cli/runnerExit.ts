// The exit codes of a CLI process that `deco-chat watch` reads to start its runner again. A refused login used to exit
// 75, the code of an update, so watch started the runner again at once: a refresh POST to /oauth/token every second,
// forever, and the agents showed "machine off" (Gui's Mac, 2026-12-08, about 8000 times).

/** The runner's CLI file changed: watch starts the new runner at once. Also a CLI error for a moment (try again). */
export const RUNNER_UPDATED = 75;
/** No session, or deco.chat refused it: only a person can fix it (`deco-chat login`). EX_NOPERM of sysexits.h. */
export const NEEDS_LOGIN = 77;

/** The exit code for a hub's own error (cli/hubProxy.ts) that is not "transient" (that one is retried, not an exit).
 *  Never RUNNER_UPDATED: an error that does not go away must not start the runner again at once. */
export const hubErrorExit = (hubError: string): number =>
  hubError === "login" ? NEEDS_LOGIN : 1;

/** What watch does when its runner exits: "now" (an update), "login" (wait until session.json changes), "later" (15 s). */
export const runnerRestart = (
  code: number | null,
): "now" | "login" | "later" =>
  code === RUNNER_UPDATED ? "now" : code === NEEDS_LOGIN ? "login" : "later";
