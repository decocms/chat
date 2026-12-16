import { NEEDS_LOGIN } from "./runnerExit";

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
    // A temporary read failure can look like a missing login even with unchanged
    // metadata. Try again after 15 minutes at most, including if stat keeps failing.
    let remaining = 60;
    const check = () => {
      const now = stamp(stat);
      if (--remaining && (now === undefined || now === before))
        schedule(check, 15_000);
      else void connectHubSocket(open, stat, retry, schedule);
    };
    schedule(check, 15_000);
  }
}
