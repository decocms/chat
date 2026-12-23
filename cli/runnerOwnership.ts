import { randomUUID } from "node:crypto";
import {
  linkSync,
  lstatSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";

export const RUNNER_PID_NAME = "herdr.pid";

type Owner = Readonly<{
  role: "legacy" | "hub";
  scope: string;
  generation: string;
}>;

/** Valid only inside the pass that received it, and only for its owner and scope. */
export type ReconcilePermission = (
  role: Owner["role"],
  scope: string,
) => boolean;

function missing(path: string) {
  try {
    lstatSync(path);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** Local handoff for participants that both use this claim. The pilot does not acquire it.
 *  An older runner can overwrite herdr.pid. Its absence never proves that older binaries
 *  cannot start. The caller must establish that all starts which can reach the same terminals
 *  use this protocol, including commands started by another profile or an older app. */
export function claimReconcileOwner(
  runnerPidFile: string,
  requested: Owner,
  current: (owner: Owner) => boolean,
  cooperating: () => boolean,
) {
  const owner = Object.freeze({ ...requested });
  const claim = `${runnerPidFile}.reconcile`;
  const canOwn = () => {
    try {
      return current(owner) && cooperating() && missing(runnerPidFile);
    } catch {
      return false;
    }
  };
  if (!canOwn()) return null;

  // Publish a complete record without replacing the winner. This is the same
  // filesystem primitive as machineId(), with no fallback that can overwrite.
  const nonce = randomUUID();
  const pending = `${claim}.${nonce}`;
  const record = JSON.stringify({ ...owner, pid: process.pid, nonce });
  try {
    writeFileSync(pending, record, { flag: "wx", mode: 0o600 });
    linkSync(pending, claim);
  } catch {
    return null;
  } finally {
    try {
      unlinkSync(pending);
    } catch {}
  }
  const stillOwned = () => {
    try {
      return readFileSync(claim, "utf8") === record;
    } catch {
      return false;
    }
  };

  let closing = false;
  let running = false;
  let drained: (() => void) | undefined;
  let releasing: Promise<boolean> | undefined;
  let invalidated = false;
  const valid = () => {
    if (closing || invalidated) return false;
    invalidated = !stillOwned() || !canOwn();
    return !invalidated;
  };

  return {
    async run<T>(pass: (permission: ReconcilePermission) => Promise<T> | T) {
      if (running || !valid()) return;
      running = true;
      let active = true;
      const permission: ReconcilePermission = (role, scope) =>
        active && role === owner.role && scope === owner.scope && valid();
      try {
        return await pass(permission);
      } finally {
        active = false;
        running = false;
        drained?.();
      }
    },
    release() {
      closing = true;
      return (releasing ??= (async () => {
        if (running) await new Promise<void>((finish) => (drained = finish));
        if (!stillOwned()) return false;
        try {
          unlinkSync(claim);
          return true;
        } catch {
          return false;
        }
      })());
    },
  };
}
