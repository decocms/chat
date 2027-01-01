// What the native apps take from this repository for their Inbox. chat-desktop's bench/inbox-ref.ts imports these names
// by their path, runs them on its cases and keeps the answer; its port (src/inbox.rs) must give the same. The web does
// not draw these lists any more, so only this test sees a change that would break the port.
//   bun test scripts/native-inbox-contract.test.ts
import { expect, test } from "bun:test";
import type { InboxResult, MeResult } from "../shared/schemas";
import { createApplicationCopy } from "../web/features/application/copy";
import {
  homeInboxCleared,
  homeInboxLists,
  homeInboxSaid,
  homeInboxWho,
  type HomeInboxCard,
} from "../web/features/application/homeInboxLists";
import {
  inboxAsks,
  inboxPreview,
  roomInboxModel,
} from "../web/features/application/roomInboxModel";

const t = createApplicationCopy("pt"),
  ME = "ana.silva@example.test",
  BIA = "bia@example.test";
const me = {
  email: ME,
  name: "Ana Silva",
  books: [
    { id: "r1", title: "Lançamento", dm: 0, members: "" },
    { id: "r2", title: "Vendas", dm: 0, members: "" },
    {
      id: "dm1",
      title: "Ana Silva & Davi",
      dm: 1,
      members: `${ME},davi@example.test`,
      peer_name: "Davi Lima",
    },
  ],
  friends: [{ email: "eva@example.test", name: "Eva" }],
} as unknown as MeResult;
type Wait = InboxResult["waits"][number];
const wait = (
  ref: string,
  ts: number,
  text: string,
  more: Partial<Wait> = {},
): Wait => ({
  book_id: "r1",
  room: "Lançamento",
  ref,
  thread: "main",
  topic: null,
  author: BIA,
  author_name: "Bia",
  text,
  ts,
  ...more,
});
const sales = { book_id: "r2", room: "Vendas" },
  proposal = { ...sales, thread: "p1", topic: "Proposta" };
const task = (id: string, title: string) => ({
  ...sales,
  epic_id: "p1",
  epic: "Proposta",
  task_id: id,
  title,
  status: "doing",
  due: null,
});
const inbox: InboxResult = {
  waits: [
    wait("m17", 1000, "@ana pode revisar o texto?"),
    wait("m18", 990, "Alguém sabe quando fecha?", { author_name: null }),
    wait("a41", 950, "⏸ Seu Claude pede permissão: rodar os testes?", {
      thread: "c1",
      topic: "Paridade",
      author: ME,
      author_name: "Ana Silva",
      about: '{"options":["Permitir","Negar"],"multi":false}',
    }),
    wait("r60", 900, "O relatório está pronto.", {
      ...sales,
      author: "ai",
      author_name: null,
      about: "Como está o relatório?",
    }),
    wait("t1", 800, "Revisar a proposta", {
      ...proposal,
      author: "eva@example.test",
      author_name: null,
    }),
    wait("ep1", 700, "review|2/2", { ...proposal, author: ME }),
  ],
  mentions: [
    // The ask m17 is this message too: it is one item.
    {
      book_id: "r1",
      room: "Lançamento",
      msg_id: 17,
      thread: "main",
      author: BIA,
      author_name: "Bia",
      text: "@ana pode revisar o texto?",
      ts: 1000,
    },
    {
      ...sales,
      msg_id: 120,
      thread: "x9",
      author: "eva@example.test",
      author_name: null,
      text: "olha isto, @ana",
      ts: 960,
    },
  ],
  tasks: [task("1", "Revisar a proposta"), task("2", "Mandar o contrato")],
  threads: [
    wait("ep1", 600, "doing|1/2", { ...proposal, author: ME }),
    wait("eq2", 500, "todo|0/0", { thread: "q2", topic: "Site", author: ME }),
  ],
};
const lists = (hidden: string[] = [], data = inbox, person = me) =>
  homeInboxLists({ data, hidden, me: person, lang: "pt", t });
/** What the bench keeps of a row. */
const row = (card: HomeInboxCard) => {
  const { waits, mentions } = homeInboxCleared([card]);
  return {
    key: card.key,
    kind: card.kind,
    room: card.room,
    where: card.where,
    author: card.author,
    text: card.text,
    about: card.about,
    ts: card.ts,
    who: homeInboxWho(card, me, t),
    said: homeInboxSaid(card),
    choices: card.choices?.options ?? null,
    count: card.count ?? 1,
    folded: (card.folded ?? []).map((one) => one.key),
    cleared: [
      ...waits.map((one) => `${one.book_id}/${one.ref}`),
      ...mentions.map((one) => `${one.book_id}/d${one.msg_id}`),
    ],
  };
};
const keys = (cards: HomeInboxCard[]) => cards.map((card) => card.key);

test("Pra você: one row for each thread, the newest first, and a question alone", () => {
  expect(lists().foryou.map(row)).toEqual([
    {
      key: "th:r1:main",
      kind: "ask",
      room: "Lançamento",
      where: "",
      author: BIA,
      text: "@ana pode revisar o texto?",
      about: "",
      ts: 1000,
      who: "Bia",
      said: "@ana pode revisar o texto?",
      choices: null,
      count: 2,
      folded: [],
      cleared: ["r1/m17", "r1/m18"],
    },
    {
      key: "th:r2:x9",
      kind: "mention",
      room: "Vendas",
      where: "",
      author: "eva@example.test",
      text: "olha isto, @ana",
      about: "",
      ts: 960,
      who: "Eva",
      said: "olha isto, @ana",
      choices: null,
      count: 1,
      folded: [],
      cleared: ["r2/d120"],
    },
    {
      key: "w:r1:a41",
      kind: "claude",
      room: "Lançamento",
      where: "Paridade",
      author: ME,
      text: "⏸ Seu Claude pede permissão: rodar os testes?",
      about: "",
      ts: 950,
      who: "Seu Claude",
      said: "rodar os testes?",
      choices: ["Permitir", "Negar"],
      count: 1,
      folded: [],
      cleared: ["r1/a41"],
    },
    {
      key: "th:r2:main",
      kind: "reply",
      room: "Vendas",
      where: "",
      author: "ai",
      text: "O relatório está pronto.",
      about: "Como está o relatório?",
      ts: 900,
      who: "chat",
      said: "O relatório está pronto.",
      choices: null,
      count: 1,
      folded: [],
      cleared: ["r2/r60"],
    },
    {
      // The task in review leads, and the thread that is ready to close is under it. ✓ does not close the thread.
      key: "th:r2:p1",
      kind: "review",
      room: "Vendas",
      where: "Proposta",
      author: "eva@example.test",
      text: "Revisar a proposta",
      about: "",
      ts: 800,
      who: "Sua tarefa",
      said: "Revisar a proposta",
      choices: null,
      count: 2,
      folded: ["e:r2:ep1"],
      cleared: ["r2/t1"],
    },
  ]);
});

test("Menções has each @ of you; Tarefas has your open threads, then the tasks that are not in review", () => {
  const { mentions, tasks } = lists();
  expect(keys(mentions)).toEqual(["th:r1:main", "th:r2:x9"]);
  expect(
    tasks.map(({ key, kind, where, text }) => ({ key, kind, where, text })),
  ).toEqual([
    {
      key: "e:r2:ep1",
      kind: "thread",
      where: "2/2 tarefas",
      text: "Proposta",
    },
    { key: "e:r1:eq2", kind: "thread", where: "Sem tarefas", text: "Site" },
    {
      key: "t:r2:2",
      kind: "task",
      where: "Proposta",
      text: "Mandar o contrato",
    },
  ]);
});

test("what you resolved in the app leaves before the server says so", () => {
  const hidden = ["r1/m17", "r2/d120", "r2/t1", "r2/t2"];
  const { foryou, tasks } = lists(hidden);
  expect(foryou.map(({ key, count }) => [key, count ?? 1])).toEqual([
    ["th:r1:main", 1],
    ["w:r1:a41", 1],
    ["th:r2:main", 1],
    ["e:r2:ep1", 1],
  ]);
  expect(keys(tasks)).toEqual(["e:r2:ep1", "e:r1:eq2"]);
  const asks = (gone: string[]) =>
    inboxAsks(roomInboxModel(inbox, "", true, gone).messages, gone).map(
      (one) => one.ref,
    );
  expect(asks([])).toEqual(["m17", "m18"]);
  expect(asks(hidden)).toEqual(["m18"]);
});

test.each<[string, Wait, Partial<ReturnType<typeof row>>]>([
  [
    "a thread's news is one of its messages, not a question from your Claude",
    wait("u12", 400, "3 mensagens novas", { thread: "n1", topic: "Site" }),
    { key: "th:r1:n1", kind: "reply", who: "Bia", said: "3 mensagens novas" },
  ],
  [
    "a thread that stopped is in Pra você, before it is ready to close",
    wait("es1", 400, "doing|1/3", {
      thread: "s1",
      topic: "Parada",
      author: "ai",
      author_name: null,
    }),
    { key: "e:r1:es1", kind: "thread", where: "1/3 tarefas", text: "Parada" },
  ],
  [
    "a DM has the name that your own list gives the person, not its stored title",
    wait("m30", 400, "Oi", { book_id: "dm1", room: "Ana Silva & Davi" }),
    { key: "th:dm1:main", room: "Davi Lima" },
  ],
  [
    "an answer that your own agent posted is from your Claude",
    wait("r31", 400, "Feito.", { author: ME, author_name: "Ana Silva" }),
    { kind: "reply", who: "Seu Claude", said: "Feito." },
  ],
  [
    "a person with no name has the first part of the address",
    wait("m32", 400, "Oi", {
      author: "caio@example.test",
      author_name: null,
    }),
    { kind: "ask", who: "caio" },
  ],
])("%s", (_, one, expected) => {
  const { foryou } = lists([], { waits: [one], mentions: [], tasks: [] });
  expect(foryou.map(row)).toEqual([expect.objectContaining(expected)]);
});

test("nothing waits, and a server that does not send the threads", () => {
  expect(lists([], { waits: [], mentions: [], tasks: [] })).toEqual({
    foryou: [],
    mentions: [],
    tasks: [],
  });
});

test("a message as one line", () => {
  expect(
    inboxPreview(
      "## Plano\n\n- **Revisar** o [texto](https://example.test)\n- `bun test`",
    ),
  ).toBe("Plano · Revisar o texto · bun test");
});
