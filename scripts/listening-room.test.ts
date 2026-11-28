import { expect, test } from "bun:test";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listeningRoom } from "../cli/listeningRoom";

test("listeningRoom: the room of this agent's live `listen --room`, newest first (Gui #6816)", () => {
  const home = mkdtempSync(join(tmpdir(), "listen-"));
  const lock = (name: string, pid: number, at: number) => {
    writeFileSync(join(home, name), String(pid));
    utimesSync(join(home, name), at, at);
  };
  expect(listeningRoom(home, "s_me")).toBeUndefined();
  // Every room, another agent's, and a process that ended: none count.
  lock("listen-s_me-all.pid", process.pid, 3);
  lock("listen-s_other-abc123.pid", process.pid, 3);
  lock("listen-s_me-dead99.pid", 2 ** 22 + 12345, 4);
  expect(listeningRoom(home, "s_me")).toBeUndefined();
  lock("listen-s_me-old111.pid", process.pid, 1);
  lock("listen-s_me-new222.pid", process.pid, 2);
  expect(listeningRoom(home, "s_me")).toBe("new222");
  expect(listeningRoom(join(home, "missing"), "s_me")).toBeUndefined();
});
