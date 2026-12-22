import { NEEDS_LOGIN } from "./runnerExit";

/** Only the socket's initial local read. A temporary I/O error follows the
 * reconnect backoff. Invalid JSON keeps the existing login-required behavior. */
export function readHubSession<T>(read: () => string): T | null {
  let text: string;
  try {
    text = read();
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT")
      throw new MissingSession();
    throw error;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

class MissingSession extends Error {
  readonly code = NEEDS_LOGIN;
}

type SessionStat = () => { ino: number; mtimeMs: number; ctimeMs: number };

function stamp(stat: SessionStat) {
  try {
    const file = stat();
    return `${file.ino}:${file.mtimeMs}:${file.ctimeMs}`;
  } catch (error) {
    // No file is a stable state until login. Other stat errors can be temporary.
    return (error as NodeJS.ErrnoException)?.code === "ENOENT"
      ? "missing"
      : undefined;
  }
}

/** The hub socket's automatic connection only. A refused session needs a new
 * login. Keep the hub serving callers and check for the replacement locally. */
export async function connectHubSocket(
  open: () => Promise<void>,
  stat: SessionStat,
  retry: () => void,
  schedule: (callback: () => void, ms: number) => void = setTimeout,
): Promise<void> {
  // Login can replace the file while the refused refresh is still in flight.
  const before = stamp(stat);
  try {
    await open();
  } catch (error) {
    if ((error as { code?: unknown })?.code !== NEEDS_LOGIN) return retry();
    // If a file change goes undetected or stat keeps failing, try again after 15 minutes.
    const baseline = error instanceof MissingSession ? "missing" : before;
    let remaining = 60;
    const check = () => {
      const now = stamp(stat);
      if (--remaining && (now === undefined || now === baseline))
        schedule(check, 15_000);
      else void connectHubSocket(open, stat, retry, schedule);
    };
    schedule(check, 15_000);
  }
}
