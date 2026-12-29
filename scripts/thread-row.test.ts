import { describe, expect, test } from "bun:test";
import type { InboxThread } from "../shared/schemas";
import { inboxThreadRows } from "../web/features/application/threadInbox";
import { DIGIT_ROWS, digitRow } from "../web/features/room-sidebar/inbox";
import { rowEnd } from "../web/features/room-sidebar/rowEnd";
import {
  rowShortcut,
  threadPreview,
  threadTip,
  threadWhy,
  type ThreadRowCopy,
} from "../web/features/room-sidebar/threadRow";
import {
  askView,
  dismissSeenId,
  inboxAsk,
  whyLines,
} from "../web/features/room-sidebar/threadAsk";
import type { MeWait } from "../shared/state/types";
import { facts } from "../shared/state/facts";

// One thread row for a room's list and the Inbox (Gimenes, 2026-12-22: "temos que usar os mesmos componentes").
const t: ThreadRowCopy = (pt, vars = {}) =>
  pt.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));
const name = (email: string) => email.split("@")[0]!;
const me = "ana@example.test";

describe("the last line", () => {
  const line = { text: "Pronto", author: me };
  test("yours, a person's, your agent's", () => {
    expect(threadPreview(line, me, name, t).who).toEqual({ kind: "you" });
    expect(
      threadPreview({ ...line, author: "bruno@example.test" }, me, name, t).who,
    ).toEqual({ kind: "person", name: "bruno" });
    expect(
      threadPreview(
        { ...line, kind: "agent", agentName: "claude" },
        me,
        name,
        t,
      ).who,
    ).toEqual({ kind: "agent", name: "claude", via: undefined });
  });
  test("a mention reads as its name", () => {
    const text =
      "[@ana](https://chat.decocms.com/u/124986da30019a99282d576bfe) viu?";
    expect(threadPreview({ ...line, text }, me, name, t).text).toBe(
      "@ana viu?",
    );
  });
  test("another person's agent says whose it is; the app's own does not", () => {
    const agent = { ...line, kind: "agent", agentName: "claude" };
    expect(
      threadPreview({ ...agent, author: "bruno@example.test" }, me, name, t)
        .who,
    ).toMatchObject({ name: "claude de bruno" });
    expect(
      threadPreview({ ...agent, author: "ai" }, me, name, t).who,
    ).toMatchObject({ name: "claude" });
  });
});

describe("the tooltip", () => {
  test("a room's row: every part it knows", () => {
    expect(
      threadTip(
        {
          title: "Página de preços",
          progress: { done: 3, total: 7 },
          last: "5 min",
          status: "doing",
          next: "Revisar o texto",
          owner: "ana",
          busy: "claude",
          why: [threadWhy(["wrote", "later"], t)!],
          opened: "2 d",
        },
        t,
      ),
    ).toEqual([
      "Página de preços",
      "Fazendo · 3/7 tarefas",
      "Próxima: Revisar o texto",
      "Dono: ana · claude",
      "Pra você: você escreveu",
      "aberta há 2 d · última há 5 min",
    ]);
  });
  test("an Inbox row: the same progress, and no line for what it does not know", () => {
    expect(
      threadTip(
        {
          title: "Página de preços",
          progress: { done: 3, total: 7 },
          last: "5 min",
          status: "doing",
        },
        t,
      ),
    ).toEqual(["Página de preços", "Fazendo · 3/7 tarefas", "última há 5 min"]);
  });
  test("all done, and a state not known yet", () => {
    const row = { title: "A", progress: { done: 2, total: 2 } };
    expect(threadTip({ ...row, status: "review" }, t)).toEqual([
      "A",
      "Em revisão · 2/2 tarefas",
      "Todas feitas",
    ]);
    expect(
      threadTip(
        { title: "A", progress: { done: 0, total: 0 }, status: null },
        t,
      ),
    ).toEqual(["A"]);
  });
  test("a reason this app does not know gives no line", () => {
    expect(threadWhy(["later"], t)).toBeNull();
  });
});

describe("the one end slot", () => {
  const progress = { done: 3, total: 7 };
  const none = { done: 0, total: 0 };
  const m = [{ ref: "m1", text: "Viu?", author: "bruno@example.test" }];
  const u = [{ ref: "ut1", text: "Oi", author: "bruno@example.test" }];
  const badge = (waits: typeof m, count: number) => ({
    waits,
    count,
    level: "mentions" as const,
  });
  test("a mention, else the number, else the tasks, else the ✓, else nothing", () => {
    expect(rowEnd({ badge: badge(m, 1), progress, done: false })).toEqual({
      kind: "mention",
    });
    expect(rowEnd({ badge: badge(u, 1), progress, done: false })).toEqual({
      kind: "unread",
      badge: badge(u, 1),
    });
    expect(rowEnd({ badge: badge([], 0), progress, done: false })).toEqual({
      kind: "tasks",
      text: "3/7",
      complete: false,
    });
    expect(rowEnd({ badge: badge([], 0), progress: none, done: true })).toEqual(
      { kind: "done" },
    );
    expect(
      rowEnd({ badge: badge([], 0), progress: none, done: false }),
    ).toBeNull();
  });
  test("a mention whose number is already read is still the @", () => {
    expect(rowEnd({ badge: badge(m, 0), progress, done: false })?.kind).toBe(
      "mention",
    );
  });
  test("a done thread: its tasks in place of the ✓, and nothing that asks for you", () => {
    expect(rowEnd({ badge: badge(m, 1), progress, done: true })).toEqual({
      kind: "tasks",
      text: "3/7",
      complete: false,
    });
    expect(rowEnd({ badge: badge(m, 1), progress: none, done: true })).toEqual({
      kind: "done",
    });
  });
  test("the level does not change it, also before /api/me gives one", () => {
    for (const level of ["activity", "mentions", undefined] as const)
      expect(
        rowEnd({ badge: { waits: m, count: 1, level }, progress, done: false }),
      ).toEqual({ kind: "mention" });
  });
});

describe("the keys on hover", () => {
  test("as the computer writes them, for the digit that opens the row", () => {
    expect(rowShortcut(3, true, t)).toEqual({
      hint: "⌘3",
      aria: "Meta+3 Control+3",
      tip: "Atalho: ⌘3, ⌃3",
    });
    expect(rowShortcut(3, false, t)).toEqual({
      hint: "Ctrl+3",
      aria: "Control+3",
      tip: "Atalho: Ctrl+3",
    });
    const press = {
      code: `Digit${DIGIT_ROWS}`,
      altKey: false,
      shiftKey: false,
    };
    expect(digitRow({ ...press, metaKey: true, ctrlKey: false }, true)).toBe(7);
    expect(digitRow({ ...press, metaKey: false, ctrlKey: true }, false)).toBe(
      7,
    );
  });
});

describe("an Inbox row's state", () => {
  const head = (fields: Partial<InboxThread>): InboxThread => ({
    book_id: "b1",
    room: "Sala",
    thread: "t1",
    title: "A",
    why: ["wrote"],
    creator: me,
    creator_agent: null,
    last: null,
    ts: 1,
    done: false,
    status: "doing",
    tasks: { done: 3, total: 7 },
    ...fields,
  });
  const row = (fields: Partial<InboxThread> = {}) => {
    const one = head(fields);
    return inboxThreadRows(
      facts({
        account: me,
        me: null,
        threads: new Map([["b1/t1", one]]),
        room: null,
        online: {},
        dismissed: new Map(),
      }),
      "threads",
      new Set(["b1/t1"]),
      undefined,
    )[0]!;
  };
  test("a page's row has its own", () => {
    expect(row()).toMatchObject({
      known: true,
      status: "doing",
      item: { tasks: { done: 3, total: 7 } },
    });
  });
  test("a row made from a wait has only a placeholder", () => {
    expect(
      row({ creator: null, status: "todo", tasks: { done: 0, total: 0 } })
        .known,
    ).toBe(false);
  });
});

describe("what waits on you, in a room as in the Inbox", () => {
  const wait = (fields: Partial<MeWait>): MeWait => ({
    book_id: "b1",
    room: "Sala",
    thread: "t1",
    topic: null,
    ref: "m12",
    author: "bruno@example.test",
    author_name: "Bruno",
    text: "Pode aprovar  a página?",
    ts: 1,
    ...fields,
  });
  const view = (waits: MeWait[]) => {
    const ask = inboxAsk(waits);
    return ask && askView(ask, name, "pt", t);
  };
  test("an unread wait alone asks nothing: the last line stays", () => {
    expect(view([wait({ ref: "ut1" })])).toBeNull();
  });
  test("the reason, and in the tooltip the request and the next action", () => {
    const asked = view([wait({}), wait({ ref: "ut1", ts: 2 })]);
    expect(asked?.reason).toBe("Bruno pede algo a você");
    expect(whyLines(asked, ["need", "wrote"], t)).toEqual([
      "Bruno pede algo a você",
      "“Pode aprovar a página?”",
      "Próxima ação: Responder a Bruno",
    ]);
    expect(view([wait({ author_name: null })])?.reason).toBe(
      "bruno pede algo a você",
    );
  });
  test("the most urgent one, with how many more", () => {
    expect(view([wait({ ts: 9 }), wait({ ref: "b13" })])).toMatchObject({
      reason: "Seu agent precisa de você na tela dele",
      next: "Responder ao agent na tela dele · e mais 1",
    });
  });
  test("with no ask: why it is for you, never an old need; not for you: no line", () => {
    expect(whyLines(null, ["need", "wrote"], t)).toEqual([
      "Pra você: você escreveu",
    ]);
    expect(whyLines(null, ["need"], t)).toEqual([
      "Pra você: você acompanha esta thread",
    ]);
    expect(whyLines(null, null, t)).toEqual([]);
  });
  test("Dispensar has seen what the row says: the ask, else the draft, else the last line", () => {
    const ask = inboxAsk([wait({})]);
    expect(dismissSeenId({ ask, lastId: 40 }, "rascunho")).toBe(12);
    expect(dismissSeenId({ ask: null, lastId: 40 }, "rascunho")).toBe(0);
    expect(dismissSeenId({ ask: null, lastId: 40 })).toBe(40);
    expect(dismissSeenId({ ask: null, lastId: undefined })).toBe(0);
  });
});
