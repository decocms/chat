import { createHash } from "node:crypto";
import type { ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export type RunnerScope = {
  account: string;
  origin: string;
  machine: string;
  login: string;
};

export type RunnerGrant = RunnerScope & { consent: string };

export function sameRunnerScope(a: RunnerScope | null, b: RunnerScope | null) {
  return (
    !!a &&
    !!b &&
    a.account === b.account &&
    a.origin === b.origin &&
    a.machine === b.machine &&
    a.login === b.login
  );
}

/** The pilot uses the hub's one HTTP socket. An exclusive bind gives each profile one supervisor, even after a crash. */
export function runnerPilotPort(profile: string) {
  const hash = createHash("sha256").update(profile).digest();
  return 49152 + (hash.readUInt16BE(0) % 16384);
}

export type RunnerProbe = ChildProcessByStdio<Writable, Readable, null>;
export type RunnerPilotState =
  | "disabled"
  | "hub-restart"
  | "signed-out"
  | "legacy-runner"
  | "idle"
  | "authenticating"
  | "starting"
  | "observing"
  | "stopping"
  | "unavailable";

/** Phase one verifies supervision. The probe never reads desired state, starts agents or controls a terminal. */
export function runnerPilot(deps: {
  grant: () => RunnerGrant | null;
  scope: () => RunnerScope | null;
  exclusive: () => boolean;
  legacy: () => boolean;
  authenticate: (scope: RunnerScope) => Promise<boolean>;
  spawnProbe: (grant: RunnerGrant) => RunnerProbe;
  retryMs?: number;
}) {
  let child: RunnerProbe | undefined;
  let verifying = false;
  let ready = false;
  let closing = false;
  let requested: RunnerGrant | null = null;
  let retryAt = 0;

  const blocked = (): RunnerPilotState | null => {
    const grant = deps.grant();
    if (!grant) return "disabled";
    if (!sameRunnerScope(grant, deps.scope())) return "signed-out";
    if (!deps.exclusive()) return "hub-restart";
    if (deps.legacy()) return "legacy-runner";
    return null;
  };
  const stop = () => {
    if (!child || closing) return;
    closing = true;
    // Close only the pipe we own. Never send a signal based on a recorded PID.
    child.stdin.destroy();
  };
  const state = (): RunnerPilotState => {
    const reason = blocked();
    if (reason) return reason;
    if (closing) return "stopping";
    if (child) return ready ? "observing" : "starting";
    if (verifying) return "authenticating";
    return Date.now() < retryAt ? "unavailable" : "idle";
  };
  const tick = async () => {
    if (blocked() || !requested || requested.consent !== deps.grant()?.consent)
      return stop();
    if (verifying || child || Date.now() < retryAt) return;
    const attempt = requested;
    verifying = true;
    try {
      const authorized = await deps.authenticate(attempt);
      if (
        attempt !== requested ||
        attempt.consent !== deps.grant()?.consent ||
        blocked()
      )
        return;
      if (!authorized) throw new Error("authentication failed");
      const own = deps.spawnProbe(attempt);
      child = own;
      // The probe writes one byte once it has verified its inherited hub generation and local scope.
      own.stdout.once("data", (data: Buffer) => {
        if (child === own && !closing && data.toString() === "1") ready = true;
      });
      own.stdin.on("error", stop);
      own.on("error", stop);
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
    ensure() {
      const grant = deps.grant();
      const scope = deps.scope();
      if (
        sameRunnerScope(grant, scope) &&
        requested?.consent !== grant?.consent
      ) {
        stop();
        requested = grant;
      }
      void tick();
      return state();
    },
    tick,
    state,
    active: () => !!child || verifying,
    stop() {
      requested = null;
      stop();
    },
  };
}
