// Search's rows (web/features/app-navigation/searchRows.ts): Cmd+K and the phone home's search in place draw the same
// rows from one function, in the order of the session's targets (search.ts), so Enter, a tap and the rows agree.
import { describe, expect, test } from "bun:test";
import { writable } from "svelte/store";
import type { MeResult, SearchResult } from "../shared/schemas";
import { createSearchSession } from "../web/features/app-navigation/search";
import {
  searchGroups,
  searchRows,
} from "../web/features/app-navigation/searchRows";
import { targetHref } from "../web/features/home/model";
import type { PersonalSession } from "../web/features/home/personal";

const book = (id: string, title: string) =>
  ({
    id,
    title,
    folder: null,
    dm: null,
    updated_at: 0,
    created_at: 0,
  }) as unknown as MeResult["books"][number];
const me = {
  email: "ana@example.test",
  books: [
    book("aaaaaaaaaaaa", "Projeto Aurora"),
    book("bbbbbbbbbbbb", "Deploy semanal"),
  ],
  people: [],
  friends: [],
  waits: [],
} as unknown as MeResult;
const result: SearchResult = {
  rooms: 2,
  epics: [
    {
      id: "e1",
      title: "Checklist do deploy",
      done: true,
      ts: 10,
      room_id: "aaaaaaaaaaaa",
      room: "Projeto Aurora",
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
      snippet: "O deploy terminou",
      room_id: "aaaaaaaaaaaa",
      room: "Projeto Aurora",
    },
  ],
};

describe("searchRows", () => {
  test("the rows are the session's targets, in their order", async () => {
    const personal = {
      state: writable({ me, identityRevision: 0 }),
      api: { search: async () => result },
    } as unknown as PersonalSession;
    const search = createSearchSession(
      personal,
      () => {},
      undefined,
      () => "https://chat.example.test",
    );
    search.open(true);
    search.edit("deploy");
    // The session asks the server 250 ms after the last letter.
    await new Promise((done) => setTimeout(done, 400));
    let view = {
      query: "",
      result: null as SearchResult | null,
      inline: false,
    };
    search.state.subscribe((value) => (view = value))();
    expect(view.inline).toBe(true);
    expect(view.result).toEqual(result);
    const rows = searchRows({
      me,
      lang: "pt",
      query: view.query,
      recent: [],
      result: view.result,
      link: search.link(view.query),
    });
    expect(rows.map((row) => targetHref(row.target))).toEqual(
      search.targets().map(targetHref),
    );
    expect(rows.map((row) => row.group)).toEqual([
      "rooms",
      "epics",
      "messages",
    ]);
    expect(rows[1]).toMatchObject({ done: true, ts: 10 });
    expect(
      searchGroups(rows, "pt").map(({ group, rows }) => [group, rows.length]),
    ).toEqual([
      ["rooms", 1],
      ["epics", 1],
      ["messages", 1],
    ]);
    search.dispose();
  });

  test("a pasted link is the one row", () => {
    const rows = searchRows({
      me,
      lang: "pt",
      query: "chat.example.test/b/bbbbbbbbbbbb",
      recent: [],
      result: null,
      link: { roomId: "bbbbbbbbbbbb" },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ group: "link", title: "Deploy semanal" });
  });
});
