// The phone's page motion (web/features/navigation/motion.ts), the history place that tells Back from Forward, its
// flag, and the saved room that a page brings into memory before its first draw.
import { describe, expect, test } from "bun:test";
import type { Room } from "../shared/room";
import { meFlags, nativeBackOn } from "../src/flags";
import {
  applicationRoute,
  createApplicationRouter,
} from "../web/features/app-navigation/router";
import { entryPlace, keepInApp } from "../web/features/navigation/back";
import {
  pageMotion,
  type NavigationKind,
} from "../web/features/navigation/motion";
import { createRootRoomSession } from "../web/features/root-room/session";

const ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb",
  INBOX = `si${"0".repeat(20)}`;
const motion = (from: string, to: string, kind: NavigationKind) =>
  pageMotion(
    applicationRoute(`http://x${from}`),
    applicationRoute(`http://x${to}`),
    kind,
  );

describe("the motion of a navigation", () => {
  const pairs = [
    ["/", `/b/${ROOM}?t=t1`],
    ["/", `/b/${ROOM}?threads=1`],
    [`/b/${ROOM}?threads=1`, `/b/${ROOM}?t=t1`],
    [`/b/${ROOM}`, `/b/${ROOM}?t=t1`],
    [`/b/${ROOM}?t=t1`, `/b/${ROOM}?threads=1`],
    [`/b/${ROOM}?t=t1`, `/b/${ROOM}?t=t2`],
    [`/b/${ROOM}?t=t1`, `/b/${OTHER}?t=t1`],
    [`/b/${INBOX}`, `/b/${ROOM}?t=t1`],
  ] as const;
  test.each(pairs)("%s to %s comes in, and goes out on Back", (from, to) => {
    expect(motion(from, to, "push")).toBe("in");
    expect(motion(from, to, "forward")).toBe("in");
    expect(motion(to, from, "back")).toBe("out");
    expect(motion(to, from, "up")).toBe("out");
  });
  test("the tabs of the foot bar are a switch", () => {
    expect(motion("/", `/b/${INBOX}`, "push")).toBeNull();
    expect(motion(`/b/${INBOX}#doc`, "/", "back")).toBeNull();
  });
  test("a page in this one's place, or the same page, does not move", () => {
    expect(motion(`/b/${ROOM}?threads=1`, `/b/${ROOM}`, "replace")).toBeNull();
    expect(motion(`/b/${ROOM}?t=t1`, `/b/${ROOM}?t=t1#m5`, "push")).toBeNull();
    expect(motion("/", "/", "back")).toBeNull();
  });
  test("the pages that the model does not have keep what they do", () => {
    expect(motion("/", "/settings", "push")).toBeNull();
    expect(motion("/archived", "/", "back")).toBeNull();
  });
});

describe("the history place", () => {
  test("a push is one more, a replace keeps it, an unmarked entry is 0", () => {
    const entries: unknown[] = [null];
    let href = "http://x/";
    const router = createApplicationRouter({
      current: () => href,
      history: {
        get state() {
          return entries.at(-1);
        },
        pushState(state: unknown, _title: string, url: string) {
          entries.push(state);
          href = new URL(url, href).href;
        },
        replaceState(state: unknown, _title: string, url: string) {
          entries[entries.length - 1] = state;
          href = new URL(url, href).href;
        },
      },
      activate() {},
      beforeChange() {},
      sameRoom: () => false,
      consumePop: () => false,
      document() {},
    });
    router.go(`/b/${ROOM}?threads=1`);
    router.go(`/b/${ROOM}?t=t1`);
    router.go(`/b/${ROOM}?t=t2`, true);
    expect(entries.map(entryPlace)).toEqual([0, 1, 2]);
    expect(keepInApp(null)).toBeNull();
  });
});

describe("the flag", () => {
  const me = "ana@example.com",
    other = "bia@example.com";
  test("not set or empty: everyone", () => {
    expect(nativeBackOn({}, me)).toBe(true);
    expect(nativeBackOn({ NATIVE_BACK: "" }, me)).toBe(true);
    expect(nativeBackOn({ NATIVE_BACK: " " }, me)).toBe(true);
    expect(nativeBackOn({ NATIVE_BACK: "on" }, me)).toBe(true);
  });
  test("the Worker var turns it off, or keeps it for some people", () => {
    expect(nativeBackOn({ NATIVE_BACK: "off" }, me)).toBe(false);
    expect(nativeBackOn({ NATIVE_BACK: " OFF " }, me)).toBe(false);
    const some = { NATIVE_BACK: `x@y.z, ${me}` };
    expect(nativeBackOn(some, " Ana@Example.com ")).toBe(true);
    expect(nativeBackOn(some, other)).toBe(false);
    // A value that names nobody is nobody.
    expect(nativeBackOn({ NATIVE_BACK: "of" }, me)).toBe(false);
  });
  test("/api/me: everyone has it, and it brings no thread prefetch", async () => {
    expect(await meFlags({}, other)).toEqual({
      dataflow: "wsme",
      native_back: true,
      smart_inbox: true,
    });
    expect(await meFlags({ NATIVE_BACK: "off" }, other)).toEqual({
      dataflow: "wsme",
      smart_inbox: true,
    });
  });
});

describe("the saved room before its first draw", () => {
  const me = "ana@example.com";
  const saved = (id: string, who = me) =>
    ({
      id,
      me: who,
      members: [who],
      messages: [],
      epics: [],
      suggestions: [],
      book: { title: "Sala" },
    }) as unknown as Room;
  function session(
    load: (account: string, id: string) => Promise<Room | null>,
  ) {
    return createRootRoomSession({
      url: () => "",
      acceptIdentity: () => false,
      onOpen() {},
      onTransition() {},
      onTerminal() {},
      whenAccount: () => () => {},
      schedule: () => 0,
      connection: () =>
        ({ start() {}, dispose() {}, send: () => true }) as never,
      persist: { load, save() {}, drop() {}, keep() {}, clear() {} } as never,
    });
  }
  test("no account known yet: nothing is read", async () => {
    let reads = 0;
    const root = session(async () => (reads++, saved(ROOM)));
    await root.warm(ROOM, null);
    root.open(ROOM, "main");
    expect(reads).toBe(0);
    expect(root.read().room).toBeNull();
  });
  test("a warm room is drawn by open itself", async () => {
    const root = session(async (_who, id) => saved(id));
    await root.warm(ROOM, me);
    root.open(ROOM, "main");
    expect(root.read().phase).toBe("cached");
    expect(root.read().room?.id).toBe(ROOM);
  });
  test("another account's room, or none, is not", async () => {
    const root = session(async (_who, id) =>
      id === ROOM ? saved(id, "bia@example.com") : null,
    );
    for (const id of [ROOM, OTHER]) {
      await root.warm(id, me);
      root.open(id, "main");
      expect(root.read().phase).toBe("loading");
    }
  });
});
