import { createHash } from "node:crypto";
import type { ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export type RunnerScope = {
  account: string;
  origin: string;
  machine: string;
  login: string;
};

export function runnerScopeKey(scope: RunnerScope | null) {
  if (!scope) return null;
  return createHash("sha256")
    .update(
      JSON.stringify([scope.account, scope.origin, scope.machine, scope.login]),
    )
    .digest("hex");
}

/** The pilot uses the hub's one HTTP socket. An exclusive bind gives each profile one supervisor. */
export function runnerPilotPort(profile: string) {
  const hash = createHash("sha256").update(profile).digest();
  return 49152 + (hash.readUInt16BE(0) % 16384);
}

export type RunnerProbe = ChildProcessByStdio<Writable, Readable, null>;
export type RunnerPilotState =
  | "idle"
  | "authenticating"
  | "starting"
  | "observing"
  | "stopping"
  | "unavailable";

/** The probe never reads desired state, starts agents or controls a terminal. */
export function runnerPilot(deps: {
  scope: () => RunnerScope | null;
  exclusive: () => boolean;
  authenticate: (scope: RunnerScope) => Promise<boolean>;
  spawnProbe: (scopeKey: string) => RunnerProbe;
  retryMs?: number;
}) {
  let child: RunnerProbe | undefined;
  let ready = false;
  let closing = false;
  let requested: { scope: RunnerScope; key: string } | undefined;
  let verifying = false;
  let retryAt = 0;
  const revoked = new Set<string>();
  const stop = () => {
    requested = undefined;
    if (!child || closing) return;
    closing = true;
    // Close only the pipe we own. A legacy runner is independent of this probe.
    child.stdin.destroy();
  };
  const state = (): RunnerPilotState => {
    if (!deps.exclusive()) return "unavailable";
    if (closing) return "stopping";
    if (!requested) return "idle";
    if (child) return ready ? "observing" : "starting";
    if (verifying) return "authenticating";
    return Date.now() < retryAt ? "unavailable" : "idle";
  };
  const tick = async () => {
    if (!requested) return;
    if (!deps.exclusive() || requested.key !== runnerScopeKey(deps.scope()))
      return stop();
    if (verifying || child || Date.now() < retryAt) return;
    const attempt = requested;
    verifying = true;
    try {
      const authorized = await deps.authenticate(attempt.scope);
      if (attempt !== requested) return;
      if (!deps.exclusive() || attempt.key !== runnerScopeKey(deps.scope()))
        return stop();
      if (!authorized) throw new Error("authentication failed");
      const own = deps.spawnProbe(attempt.key);
      child = own;
      own.stdout.once("data", (data: Buffer) => {
        if (child === own && !closing && data.toString() === "1") ready = true;
      });
      const closePipe = () => {
        if (child !== own) return;
        closing = true;
        own.stdin.destroy();
      };
      own.stdin.on("error", closePipe);
      own.on("error", closePipe);
      own.once("close", () => {
        if (child !== own) return;
        child = undefined;
        ready = closing = false;
        retryAt = Date.now() + (deps.retryMs ?? 15_000);
      });
    } catch {
      retryAt = Date.now() + (deps.retryMs ?? 15_000);
    } finally {
      verifying = false;
    }
  };
  return {
    authorize(key: string) {
      const scope = deps.scope();
      if (
        !scope ||
        revoked.has(key) ||
        key !== runnerScopeKey(scope) ||
        !deps.exclusive()
      )
        return false;
      if (requested?.key !== key) {
        stop();
        requested = { scope, key };
        retryAt = 0;
      }
      void tick();
      return true;
    },
    revoke(key: string) {
      if (!/^[a-f0-9]{64}$/.test(key)) return;
      revoked.add(key);
      if (requested?.key === key) stop();
    },
    tick,
    state,
    observes: (key: string | null) => !!key && requested?.key === key && state() === "observing",
    active: () => !!child || verifying,
    stop,
  };
}
