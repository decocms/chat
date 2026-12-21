// "Nova thread" (web/features/app-navigation/newThreadLauncher.ts, newThreadRoom.ts; approved mock v2): the picker's
// groups and its first room, ⌘↑ / ⌘↓ and ⌘1…⌘9, the key that opens it, the room the room composer binds to (its @
// list's people and agents, per picked room), and the composer's send that makes the thread first (its files too).
import { describe, expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import { threadRooms } from "../web/features/app-navigation/newThread";
import {
  cycleRoom,
  defaultRoom,
  isLauncherShortcut,
  LAUNCHER_THREAD,
  launcherKey,
  pickerGroups,
  rememberedRoom,
  rememberRoom,
  threadRequest,
} from "../web/features/app-navigation/newThreadLauncher";
import { overRpc } from "../web/features/app-navigation/newThread";
import { loadLauncherRoom } from "../web/features/app-navigation/newThreadRoom";
import { mentionPicks } from "../web/features/composer/model";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import type { RoomStateEvent } from "../shared/events";
import type { AgentsResult } from "../shared/schemas";

const book = (id: string, title: string, opened_at: number) =>
  ({
    id,
    title,
    folder: null,
    dm: null,
    updated_at: 0,
    created_at: 0,
    opened_at,
  }) as unknown as MeResult["books"][number];

// Twelve rooms, opened from r01 (last) to r12 (first): threadRooms puts r01 first.
const rooms = threadRooms(
  Array.from({ length: 12 }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    return book(
      `room0000${n}aa`,
      `Sala ${String.fromCharCode(76 - index)}`,
      100 - index,
    );
  }),
);

describe("pickerGroups", () => {
  test("Recentes: the nine rooms opened last, in that order; Outras salas: the rest by name", () => {
    const { recent, others } = pickerGroups(rooms);
    expect(recent.map((room) => room.id)).toEqual(
      rooms.slice(0, 9).map((room) => room.id),
    );
    expect(others.map((room) => room.title)).toEqual([
      "Sala A",
      "Sala B",
      "Sala C",
    ]);
  });

  test("fewer than nine rooms: all are recent", () => {
    const { recent, others } = pickerGroups(rooms.slice(0, 3));
    expect(recent).toHaveLength(3);
    expect(others).toHaveLength(0);
  });
});

describe("defaultRoom", () => {
  test("the room on screen when you can post a thread in it", () => {
    expect(defaultRoom(rooms, rooms[4]!.id)).toBe(rooms[4]!.id);
  });
  test("else the room you opened last (the Inbox, a DM)", () => {
    expect(defaultRoom(rooms, "si0123456789abcdef0123")).toBe(rooms[0]!.id);
    expect(defaultRoom(rooms, null)).toBe(rooms[0]!.id);
  });
  test("no rooms: none", () => {
    expect(defaultRoom([], null)).toBeNull();
  });
});

describe("cycleRoom", () => {
  const order = ["a", "b", "c"];
  test("⌘↓ goes to the next room and around the end", () => {
    expect(cycleRoom(order, "a", 1)).toBe("b");
    expect(cycleRoom(order, "c", 1)).toBe("a");
  });
  test("⌘↑ goes to the room before and around the start", () => {
    expect(cycleRoom(order, "b", -1)).toBe("a");
    expect(cycleRoom(order, "a", -1)).toBe("c");
  });
  test("an unknown room starts at an end; no rooms, none", () => {
    expect(cycleRoom(order, "z", 1)).toBe("a");
    expect(cycleRoom(order, null, -1)).toBe("c");
    expect(cycleRoom([], "a", 1)).toBeNull();
  });
});

const key = (
  init: Partial<KeyboardEvent> & { key: string; code?: string },
): Pick<
  KeyboardEvent,
  "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
> => ({
  code: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...init,
});

describe("launcherKey", () => {
  test("⌘Enter makes the thread and stays; ⌘↑ / ⌘↓ step; ⌘1…⌘9 pick a recent room", () => {
    expect(launcherKey(key({ key: "Enter", metaKey: true }), true)).toEqual({
      kind: "stay",
    });
    expect(launcherKey(key({ key: "ArrowUp", metaKey: true }), true)).toEqual({
      kind: "cycle",
      step: -1,
    });
    expect(launcherKey(key({ key: "ArrowDown", metaKey: true }), true)).toEqual(
      { kind: "cycle", step: 1 },
    );
    expect(
      launcherKey(key({ key: "3", code: "Digit3", metaKey: true }), true),
    ).toEqual({ kind: "slot", index: 2 });
  });
  test("Ctrl off a Mac; plain keys, ⌘0, Shift and Alt are the field's", () => {
    expect(launcherKey(key({ key: "Enter", ctrlKey: true }), false)).toEqual({
      kind: "stay",
    });
    expect(launcherKey(key({ key: "Enter", ctrlKey: true }), true)).toBeNull();
    expect(launcherKey(key({ key: "Enter" }), true)).toBeNull();
    expect(
      launcherKey(key({ key: "0", code: "Digit0", metaKey: true }), true),
    ).toBeNull();
    expect(
      launcherKey(key({ key: "Enter", metaKey: true, shiftKey: true }), true),
    ).toBeNull();
    expect(
      launcherKey(key({ key: "ArrowUp", metaKey: true, altKey: true }), true),
    ).toBeNull();
  });
});

describe("isLauncherShortcut", () => {
  test("⌥⌘N on a Mac (by its code: ⌥N types a dead key), Ctrl+Alt+N elsewhere", () => {
    expect(
      isLauncherShortcut(
        key({ key: "˜", code: "KeyN", metaKey: true, altKey: true }),
        true,
      ),
    ).toBe(true);
    expect(
      isLauncherShortcut(
        key({ key: "n", code: "KeyN", ctrlKey: true, altKey: true }),
        false,
      ),
    ).toBe(true);
  });
  test("not ⌘N, ⌘⇧N or ⌥N alone (the browser's and the text's)", () => {
    expect(
      isLauncherShortcut(key({ key: "n", code: "KeyN", metaKey: true }), true),
    ).toBe(false);
    expect(
      isLauncherShortcut(
        key({
          key: "N",
          code: "KeyN",
          metaKey: true,
          altKey: true,
          shiftKey: true,
        }),
        true,
      ),
    ).toBe(false);
    expect(
      isLauncherShortcut(key({ key: "˜", code: "KeyN", altKey: true }), true),
    ).toBe(false);
  });
});

describe("rememberRoom", () => {
  test("the Inbox's launcher keeps the room Esc left with a draft, until a thread is made", () => {
    rememberRoom("bbbbbbbbbbbb");
    expect(rememberedRoom()).toBe("bbbbbbbbbbbb");
    rememberRoom(null);
    expect(rememberedRoom()).toBeNull();
  });
});

const ME = "ana@example.test";
/** A room's snapshot as GET /api/books/:id/room answers it (only what the composer reads). */
const snapshot = (members: string[], names: Record<string, string>) =>
  ({
    t: "state",
    me: ME,
    book: { title: "Sala", owner: ME },
    messages: [],
    epics: [],
    members,
    online: [],
    names,
    handles: {},
    suggestions: [],
  }) as unknown as RoomStateEvent;
/** A room's agents read: Bia's Claude in the roster. */
const agentsRead = (email: string, name: string) =>
  ({
    claude_on: false,
    sandboxes: [],
    agents: [],
    roster: [
      {
        email,
        name,
        agent_id: `a_${name}`,
        kind: "claude",
        handle: name,
      },
    ],
  }) as unknown as AgentsResult;

describe("loadLauncherRoom (the room composer's room)", () => {
  const read = {
    room: async (id: string) =>
      id === "produto00001"
        ? snapshot([ME, "bia@example.test"], { "bia@example.test": "Bia Lima" })
        : id === "marketing001"
          ? snapshot([ME, "caio@example.test"], {
              "caio@example.test": "Caio Reis",
            })
          : null,
    agents: async (id: string) =>
      id === "produto00001"
        ? agentsRead("bia@example.test", "claude-bia")
        : agentsRead("caio@example.test", "codex-caio"),
  };
  test("@ suggests the picked room's people and agents, as the room composer's own list", async () => {
    const bound = await loadLauncherRoom("produto00001", ME, read);
    expect(bound?.room.id).toBe("produto00001");
    const picks = mentionPicks("@", 1, bound!.room, {}, bound!.agents, []);
    const labels = JSON.stringify(picks);
    expect(labels).toContain("Bia Lima");
    expect(labels).toContain("claude-bia");
  });
  test("another room rebinds: its people and agents, not the first room's", async () => {
    const first = await loadLauncherRoom("produto00001", ME, read);
    const second = await loadLauncherRoom("marketing001", ME, read);
    expect(second?.room.members).toContain("caio@example.test");
    expect(second?.room.members).not.toContain("bia@example.test");
    const picks = JSON.stringify(
      mentionPicks("@", 1, second!.room, {}, second!.agents, []),
    );
    expect(picks).toContain("Caio Reis");
    expect(picks).toContain("codex-caio");
    expect(picks).not.toContain("claude-bia");
    expect(first?.room.id).not.toBe(second?.room.id);
  });
  test("a room's +: the open room, with no snapshot read", async () => {
    let reads = 0;
    const open = await loadLauncherRoom("produto00001", ME, read);
    const bound = await loadLauncherRoom(
      "produto00001",
      ME,
      {
        room: async (id) => {
          reads++;
          return read.room(id);
        },
        agents: read.agents,
      },
      open!.room,
    );
    expect(reads).toBe(0);
    expect(bound?.room).toBe(open!.room);
  });
  test("no snapshot (not a member, offline): no room; no agents read: people only", async () => {
    expect(await loadLauncherRoom("unknown00000", ME, read)).toBeNull();
    const bound = await loadLauncherRoom("produto00001", ME, {
      room: read.room,
      agents: async () => {
        throw new Error("offline");
      },
    });
    expect(bound?.agents).toEqual([]);
  });
});

describe("threadRequest (the composer's send makes the thread first)", () => {
  const rpc = (refuse?: RoomCommand["t"]) => {
    const sent: { room: string; command: RoomCommand }[] = [];
    const call = (async (
      _method: "room.command",
      params: { room: string; command: RoomCommand },
    ) => {
      sent.push(params);
      return params.command.t === refuse
        ? { ok: false, error: { code: -32000, message: "no" } }
        : { ok: true, result: { events: [] } };
    }) as never;
    return { sent, rpc: { call } };
  };
  const message = (extra: Partial<Extract<RoomCommand, { t: "msg" }>> = {}) =>
    ({
      t: "msg",
      thread: LAUNCHER_THREAD,
      text: "  Revisar o fluxo de Pix\ncom o time ",
      files: ["file-1", "file-2"],
      client_id: "0b4f3c52-1d6e-4c6e-9f43-1f5d2c4b8a10",
      invite: ["caio@example.test"],
      sent_via: "web",
      ...extra,
    }) as RoomCommand;

  test("the thread (titled by the text, via inbox), then the composer's message in it, files and invites too", async () => {
    const { sent, rpc: client } = rpc();
    const made: string[] = [];
    const request = threadRequest(overRpc(client, "produto00001"), {
      fallbackTitle: "Thread",
      via: "inbox",
      made: (thread) => made.push(thread),
    });
    const answer = await request(message());
    expect(answer.ok).toBe(true);
    expect(sent.map((one) => one.room)).toEqual([
      "produto00001",
      "produto00001",
    ]);
    const epic = sent[0]!.command as Extract<RoomCommand, { t: "epic" }>;
    expect(epic).toMatchObject({
      t: "epic",
      title: "Revisar o fluxo de Pix",
      via: "inbox",
    });
    expect(epic.id).toMatch(/^[0-9a-f]{8}$/);
    expect(sent[1]!.command).toEqual({
      ...(message() as object),
      thread: epic.id,
    } as RoomCommand);
    expect(made).toEqual([epic.id!]);
  });

  test("switching rooms rebinds: each room's request makes its thread in that room", async () => {
    const { sent, rpc: client } = rpc();
    for (const room of ["produto00001", "marketing001"])
      await threadRequest(overRpc(client, room), {
        fallbackTitle: "Thread",
        made: () => {},
      })(message({ client_id: crypto.randomUUID() }));
    expect(sent.map((one) => `${one.room}:${one.command.t}`)).toEqual([
      "produto00001:epic",
      "produto00001:msg",
      "marketing001:epic",
      "marketing001:msg",
    ]);
  });

  test("a retry of the same message reuses its thread id (the room takes it as the same create)", async () => {
    const epics: string[] = [];
    let fail = true;
    const request = threadRequest(
      async (command): Promise<CommandOutcome> => {
        if (command.t === "epic") epics.push(command.id!);
        if (command.t === "msg" && fail) {
          fail = false;
          return { ok: false, error: "timeout" };
        }
        return { ok: true };
      },
      { fallbackTitle: "Thread", made: () => {} },
    );
    expect((await request(message())).ok).toBe(false);
    expect((await request(message())).ok).toBe(true);
    expect(epics).toHaveLength(2);
    expect(epics[0]).toBe(epics[1]);
  });

  test("a refused thread sends no message and tells the launcher", async () => {
    const { sent, rpc: client } = rpc("epic");
    const failed: (string | undefined)[] = [];
    const answer = await threadRequest(overRpc(client, "produto00001"), {
      fallbackTitle: "Thread",
      made: () => {},
      failed: (id) => failed.push(id),
    })(message());
    expect(answer.ok).toBe(false);
    expect(sent).toHaveLength(1);
    expect(failed).toEqual(["0b4f3c52-1d6e-4c6e-9f43-1f5d2c4b8a10"]);
  });

  test("a poll makes the thread by its question; other commands and other threads pass through", async () => {
    const seen: RoomCommand[] = [];
    const request = threadRequest(
      async (command) => {
        seen.push(command);
        return { ok: true };
      },
      { fallbackTitle: "Thread", made: () => {} },
    );
    await request({
      t: "poll.create",
      thread: LAUNCHER_THREAD,
      question: "Qual data do offsite?",
      options: ["março", "abril"],
      multi: false,
    });
    expect(seen[0]).toMatchObject({
      t: "epic",
      title: "Qual data do offsite?",
    });
    expect(seen[1]).toMatchObject({
      t: "poll.create",
      thread: (seen[0] as { id: string }).id,
    });
    seen.length = 0;
    await request({ t: "react", id: 7, emoji: "👍" });
    await request(message({ thread: "a1b2c3d4" }));
    expect(seen.map((one) => one.t)).toEqual(["react", "msg"]);
  });
});
