// Cmd+K actions (web/features/app-navigation/commands.ts) and their place in
// the search session (search.ts) and the palette rows (searchRows.ts).
import { describe, expect, test } from "bun:test";
import { writable } from "svelte/store";
import type { MeResult, SearchResult } from "../shared/schemas";
import {
  commandPicks,
  createKeySequence,
} from "../web/features/app-navigation/commands";
import { createSearchSession } from "../web/features/app-navigation/search";
import {
  isCommandRow,
  paletteRows,
} from "../web/features/app-navigation/searchRows";
import { targetHref } from "../web/features/home/model";
import type { PersonalSession } from "../web/features/home/personal";
import type { RecentPlace } from "../web/features/navigation/recent";

const ids = (query: string) => commandPicks(query).map((command) => command.id);

describe("commandPicks", () => {
  test("an empty query lists every action, in order", () => {
    expect(ids("")).toEqual([
      "inbox",
      "settings",
      "archived",
      "newThread",
      "newRoom",
    ]);
    expect(ids("   ")).toEqual(ids(""));
  });
  test("gi and g i pick Go to Inbox only", () => {
    expect(ids("gi")).toEqual(["inbox"]);
    expect(ids("g i")).toEqual(["inbox"]);
    expect(ids("GI")).toEqual(["inbox"]);
  });
  test("ns and n s pick New room only", () => {
    expect(ids("ns")).toEqual(["newRoom"]);
    expect(ids("n s")).toEqual(["newRoom"]);
  });
  test("inbox, config, settings and accented settings match", () => {
    expect(ids("inbox")).toEqual(["inbox"]);
    expect(ids("config")).toEqual(["settings"]);
    expect(ids("settings")).toEqual(["settings"]);
    expect(ids("configurações")).toEqual(["settings"]);
    expect(ids("configuracoes")).toEqual(["settings"]);
  });
  test("text with no match returns nothing", () => {
    expect(ids("zzzz")).toEqual([]);
    expect(ids("xyzzy")).toEqual([]);
  });
  test("thread actions appear only with an open thread", () => {
    expect(commandPicks("", true).map((command) => command.id)).toEqual([
      "inbox",
      "settings",
      "archived",
      "newThread",
      "newRoom",
      "threadDone",
      "threadTodo",
      "threadReview",
    ]);
    expect(commandPicks("tf", true).map((command) => command.id)).toEqual([
      "threadDone",
    ]);
    expect(commandPicks("t a", true).map((command) => command.id)).toEqual([
      "threadTodo",
    ]);
    expect(commandPicks("revisão", true).map((command) => command.id)).toEqual([
      "threadReview",
    ]);
    expect(ids("feita")).toEqual([]);
  });
});

describe("createKeySequence", () => {
  const seq = (wait = 1000) => {
    let time = 0;
    const push = createKeySequence(() => time, wait);
    return {
      push,
      at(next: number) {
        time = next;
      },
    };
  };
  test("g i inside the wait opens Inbox", () => {
    const keys = seq();
    expect(keys.push("g")).toBeNull();
    keys.at(400);
    expect(keys.push("i")).toBe("inbox");
  });
  test("g i after the wait does nothing", () => {
    const keys = seq();
    expect(keys.push("g")).toBeNull();
    keys.at(1001);
    expect(keys.push("i")).toBeNull();
  });
  test("g x does nothing", () => {
    const keys = seq();
    expect(keys.push("g")).toBeNull();
    expect(keys.push("x")).toBeNull();
  });
  test("g g i opens Inbox: the second g starts again", () => {
    const keys = seq();
    expect(keys.push("g")).toBeNull();
    expect(keys.push("g")).toBeNull();
    expect(keys.push("i")).toBe("inbox");
  });
  test("n s opens New room", () => {
    const keys = seq();
    expect(keys.push("n")).toBeNull();
    expect(keys.push("s")).toBe("newRoom");
  });
  test("g n s opens New room", () => {
    const keys = seq();
    expect(keys.push("g")).toBeNull();
    expect(keys.push("n")).toBeNull();
    expect(keys.push("s")).toBe("newRoom");
  });
  test("n i does nothing", () => {
    const keys = seq();
    expect(keys.push("n")).toBeNull();
    expect(keys.push("i")).toBeNull();
  });
  test("uppercase letters count as the same keys", () => {
    const keys = seq();
    expect(keys.push("G")).toBeNull();
    expect(keys.push("I")).toBe("inbox");
    expect(keys.push("N")).toBeNull();
    expect(keys.push("S")).toBe("newRoom");
  });
  test("t f marks the thread done only when thread actions are available", () => {
    let time = 0;
    const closed = createKeySequence(
      () => time,
      1000,
      () => commandPicks(""),
    );
    expect(closed("t")).toBeNull();
    expect(closed("f")).toBeNull();
    const open = createKeySequence(
      () => time,
      1000,
      () => commandPicks("", true),
    );
    expect(open("t")).toBeNull();
    expect(open("f")).toBe("threadDone");
    expect(open("T")).toBeNull();
    expect(open("A")).toBe("threadTodo");
    expect(open("t")).toBeNull();
    expect(open("r")).toBe("threadReview");
  });
});

const book = (id: string, title: string, dm: string | null = null) =>
  ({
    id,
    title,
    folder: null,
    dm,
    updated_at: 0,
    created_at: 0,
  }) as unknown as MeResult["books"][number];

const me = {
  email: "ana@example.test",
  books: [
    book("aaaaaaaaaaaa", "Inbox notes"),
    book("bbbbbbbbbbbb", "Deploy semanal"),
    book("cccccccccccc", "Ana", "dm"),
  ],
  people: [],
  friends: [],
  waits: [],
} as unknown as MeResult;

const recent: RecentPlace[] = [
  { roomId: "bbbbbbbbbbbb", thread: "main", room: "Deploy semanal", title: "" },
];

const result: SearchResult = {
  rooms: 1,
  epics: [
    {
      id: "e1",
      title: "Inbox thread",
      done: false,
      ts: 10,
      room_id: "aaaaaaaaaaaa",
      room: "Inbox notes",
    },
  ],
  messages: [
    {
      id: 7,
      thread: "main",
      topic: null,
      author: "bruno@example.test",
      by_agent: false,
      via: null,
      ts: 20,
      files: [],
      snippet: "inbox later",
      room_id: "aaaaaaaaaaaa",
      room: "Inbox notes",
    },
  ],
};

function session(
  run: (id: string) => void = () => {},
  thread: () => boolean = () => false,
) {
  const personal = {
    state: writable({ me, identityRevision: 0 }),
    api: { search: async () => result },
  } as unknown as PersonalSession;
  return createSearchSession(
    personal,
    () => {},
    undefined,
    () => "https://chat.example.test",
    () => recent,
    run,
    thread,
  );
}

const kinds = (search: ReturnType<typeof session>) =>
  search
    .entries()
    .map((entry) =>
      entry.kind === "command" ? entry.id : targetHref(entry.target),
    );

describe("search session actions", () => {
  test("empty field: actions after Recents and before Rooms", () => {
    const search = session();
    search.open();
    const list = search.entries();
    expect(list[0]).toMatchObject({ kind: "target" });
    expect(list.findIndex((entry) => entry.kind === "command")).toBe(1);
    expect(
      list.filter((entry) => entry.kind === "command").map((entry) => entry.id),
    ).toEqual(["inbox", "settings", "archived", "newThread", "newRoom"]);
    const firstRoom = list.findIndex(
      (entry) =>
        entry.kind === "target" && entry.target.roomId === "aaaaaaaaaaaa",
    );
    expect(firstRoom).toBeGreaterThan(5);
    const inThread = session(
      () => {},
      () => true,
    );
    inThread.open();
    expect(
      inThread
        .entries()
        .filter((entry) => entry.kind === "command")
        .map((entry) => entry.id),
    ).toEqual([
      "inbox",
      "settings",
      "archived",
      "newThread",
      "newRoom",
      "threadDone",
      "threadTodo",
      "threadReview",
    ]);
    inThread.dispose();
    expect(search.targets()[0]).toEqual({
      roomId: "bbbbbbbbbbbb",
      thread: "main",
    });
    let selected = 0;
    search.state.subscribe((value) => (selected = value.selected))();
    expect(selected).toBe(0);
    search.dispose();
  });

  test("with text: actions after rooms and DMs, before threads and messages", async () => {
    const search = session();
    search.open();
    search.edit("inbox");
    await new Promise((done) => setTimeout(done, 400));
    const list = search.entries();
    const groups = list.map((entry) =>
      entry.kind === "command"
        ? "actions"
        : entry.target.messageId
          ? "messages"
          : entry.target.thread
            ? "epics"
            : "rooms",
    );
    const actions = groups.indexOf("actions");
    expect(actions).toBeGreaterThan(-1);
    expect(groups.slice(0, actions).every((group) => group === "rooms")).toBe(
      true,
    );
    expect(
      groups
        .slice(actions)
        .some((group) => group === "epics" || group === "messages"),
    ).toBe(true);
    expect(groups.lastIndexOf("actions")).toBeLessThan(
      groups.findIndex((group) => group === "epics" || group === "messages"),
    );
    search.dispose();
  });

  test("no actions when inline, only, or a pasted link", () => {
    const inline = session();
    inline.open(true);
    expect(inline.entries().every((entry) => entry.kind === "target")).toBe(
      true,
    );
    inline.dispose();

    const only = session();
    only.open(false, ["aaaaaaaaaaaa"]);
    expect(only.entries().every((entry) => entry.kind === "target")).toBe(true);
    only.dispose();

    const link = session();
    link.open();
    link.edit("https://chat.example.test/b/aaaaaaaaaaaa");
    expect(link.entries()).toHaveLength(1);
    expect(link.entries()[0]?.kind).toBe("target");
    link.dispose();
  });

  test("move wraps around, including the actions", () => {
    const search = session();
    search.open();
    const count = search.entries().length;
    expect(count).toBeGreaterThan(search.targets().length);
    search.move(-1);
    let selected = 0;
    search.state.subscribe((value) => (selected = value.selected))();
    expect(selected).toBe(count - 1);
    search.move(1);
    search.state.subscribe((value) => (selected = value.selected))();
    expect(selected).toBe(0);
    search.dispose();
  });

  test("Enter on an action closes Search and runs it once", () => {
    const ran: string[] = [];
    const search = session((id) => ran.push(id));
    search.open();
    const index = search
      .entries()
      .findIndex(
        (entry) => entry.kind === "command" && entry.id === "settings",
      );
    search.select(index);
    search.activate();
    let open = true;
    search.state.subscribe((value) => (open = value.open))();
    expect(open).toBe(false);
    expect(ran).toEqual(["settings"]);
    search.activateCommand("settings");
    expect(ran).toEqual(["settings"]);
    search.dispose();
  });

  test("the drawn rows are the session entries, in order", async () => {
    const search = session();
    search.open();
    const drawn = (
      query: string,
      extra: Partial<{
        inline: boolean;
        only: readonly string[] | null;
        link: { roomId: string } | null;
      }> = {},
    ) =>
      paletteRows({
        me,
        lang: "pt",
        query,
        recent,
        result: extra.inline ? null : query.trim() ? result : null,
        link: extra.link ?? search.link(query),
        only: extra.only,
        inline: extra.inline,
      });
    const same = () => {
      let view = {
        query: "",
        result: null as SearchResult | null,
        inline: false,
        only: null as readonly string[] | null,
      };
      search.state.subscribe((value) => (view = value))();
      const rows = paletteRows({
        me,
        lang: "pt",
        query: view.query,
        recent,
        result: view.result,
        link: search.link(view.query),
        only: view.only,
        inline: view.inline,
      });
      expect(
        rows.map((row) =>
          isCommandRow(row) ? row.command : targetHref(row.target),
        ),
      ).toEqual(kinds(search));
    };
    same();
    search.edit("inbox");
    await new Promise((done) => setTimeout(done, 400));
    same();
    search.close();
    search.open(true);
    same();
    search.close();
    search.open(false, ["aaaaaaaaaaaa"]);
    same();
    search.close();
    search.open();
    search.edit("https://chat.example.test/b/bbbbbbbbbbbb");
    same();
    expect(drawn("").length).toBeGreaterThan(0);
    search.dispose();
  });
});
