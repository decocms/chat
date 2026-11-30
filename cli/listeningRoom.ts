import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The room that this agent listens to now, from the lock file of its running `listen --room` (listen-<agent>-<room>.pid).
 * A Claude started with `/deco-chat:listen <room>` in a folder that no link names has no room for the folder, and its
 * permission hook then asked only in the terminal (Gui #6816). Newest live lock first; a lock whose process ended
 * does not count.
 */
export function listeningRoom(home: string, agent: string): string | undefined {
  const prefix = `listen-${agent}-`;
  let files: string[] = [];
  try {
    files = readdirSync(home).filter((f) => f.startsWith(prefix) && f.endsWith(".pid") && f !== `${prefix}all.pid`);
  } catch {
    return undefined;
  }
  const live = files.flatMap((f) => {
    try {
      const pid = Number(readFileSync(join(home, f), "utf8"));
      if (!(pid > 1)) return [];
      process.kill(pid, 0);
      return [{ room: f.slice(prefix.length, -4), at: statSync(join(home, f)).mtimeMs }];
    } catch {
      return [];
    }
  });
  return live.sort((a, b) => b.at - a.at).find((x) => /^[a-z0-9]+$/.test(x.room))?.room;
}
