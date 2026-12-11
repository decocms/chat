// The hub reports a session as ended only when it saw the pids of its Claude exit, never from a list sent after a
// (re)connect (cli/hubLive.ts, src/agentPresence.ts).
import { expect, test } from "bun:test";
import {
  liveMessages,
  sweepLive,
  type Listener,
  type Stop,
} from "../cli/hubLive";

const S1 = `s_${"1".repeat(32)}`,
  S2 = `s_${"2".repeat(32)}`,
  S3 = `s_${"3".repeat(32)}`;

const parse = (messages: string[]) => messages.map((m) => JSON.parse(m));

test("a session ends only when every pid the hub tracked for it is gone", () => {
  const live = new Map<string, Listener[]>([
    [S1, [{ pid: 101, book: "roomaa" }]],
    // Two listeners (two rooms) of one session: one exits, the session lives.
    [
      S2,
      [
        { pid: 201, book: "roomaa" },
        { pid: 202, book: "roombb" },
      ],
    ],
  ]);
  const dead = new Set([101, 202]);
  const out = sweepLive(live, (pid) => !dead.has(pid), 5);
  expect(out.exited).toEqual([S1]);
  expect(out.changed).toBe(true);
  expect(out.stopped).toEqual([
    { agent: S1, book: "roomaa", at: 5 },
    { agent: S2, book: "roombb", at: 5 },
  ]);
  expect([...live]).toEqual([[S2, [{ pid: 201, book: "roomaa" }]]]);
  // Nothing else died: nothing changes, nothing is reported again.
  expect(sweepLive(live, (pid) => !dead.has(pid), 6)).toEqual({
    changed: false,
    stopped: [],
    exited: [],
  });
});

test("a session the hub does not track is never reported as ended", () => {
  // S3 lives on the server (its listen never came through this hub, or the hub lost it), but the hub has no pid of it.
  const live = new Map<string, Listener[]>([[S1, [{ pid: 101 }]]]);
  const out = sweepLive(live, () => true, 5);
  expect(out.exited).toEqual([]);
  expect(out.exited).not.toContain(S3);
});

test("a socket that opens gets the list of live sessions and no exit; an exit the hub saw is sent once", () => {
  const stopped: Stop[] = [];
  const exited: string[] = [];
  // The socket (re)opens (sent = ""): only the list, even though S3 is not in it.
  let out = liveMessages([S2, S1], "", stopped, exited);
  expect(parse(out.messages)).toEqual([{ t: "sessions", ids: [S1, S2] }]);
  // Nothing changed: nothing to send.
  out = liveMessages([S1, S2], out.sent, stopped, exited);
  expect(out.messages).toEqual([]);
  // The hub saw S1's Claude exit: the exit, then the new list.
  const live = new Map<string, Listener[]>([
    [S1, [{ pid: 101, book: "roomaa" }]],
    [S2, [{ pid: 201 }]],
  ]);
  const swept = sweepLive(live, (pid) => pid !== 101, 9);
  stopped.push(...swept.stopped);
  exited.push(...swept.exited);
  out = liveMessages([...live.keys()], out.sent, stopped, exited);
  expect(parse(out.messages)).toEqual([
    {
      t: "listeners-stopped",
      listeners: [{ agent: S1, book: "roomaa", at: 9 }],
    },
    { t: "exited", ids: [S1] },
    { t: "sessions", ids: [S2] },
  ]);
  expect([stopped.length, exited.length]).toEqual([0, 0]);
  // A reconnect sends the list again, but no exit.
  expect(parse(liveMessages([S2], "", stopped, exited).messages)).toEqual([
    { t: "sessions", ids: [S2] },
  ]);
});

test("many exits go in chunks of 20", () => {
  const exited = Array.from(
    { length: 25 },
    (_, i) => `s_${i.toString(16).padStart(32, "0")}`,
  );
  const out = parse(liveMessages([], "", [], exited).messages);
  expect(out.map((m) => m.ids.length)).toEqual([20, 5]);
});
