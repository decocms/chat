import { chatTime, chatDateTime } from "../web/features/chat/time";
import { productionStatuses } from "../web/features/chat/production";
import {
  dismissProd,
  dismissedProds,
  KEPT_DISMISSALS,
  prodCardShown,
  prodDismissKey,
} from "../web/features/chat/prodDismiss";
import { expect, test } from "bun:test";
import { visibleChatMessages } from "../web/features/chat/privacy";
import type { Room, Message } from "../shared/room";
import type { ChatMessage } from "../web/app/chatTypes";
import {
  canStartThread,
  continues,
  foldMessages,
  presenceParts,
  systemSummary,
  systemFooter,
  standaloneLines,
  messageFooters,
  threadWorkers,
  workerMemo,
  reminderParts,
  deployParts,
  messageKind,
  mentionAuthor,
  mentionsReader,
  answeredByReader,
  threadFrom,
  agentOfPerson,
  isBotOwner,
} from "../web/features/chat/model";
import { createApplicationCopy } from "../web/features/application/copy";
import { lineById } from "../shared/replica/privacy";
import { askLines } from "../web/features/composer/asks";
import { agentMark } from "../web/lib/components/agent";
import { inRoster, rosterAll, rosterOf, rosterRoom } from "../shared/callable";
const message = (id: number, text = "text", thread = "main"): Message => ({
  id,
  text,
  thread,
  author: "me@test",
  ts: id * 1000,
});
const room = (messages: Message[]): Room => ({
  id: "r",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test"],
  online: [],
  messages,
  typing: {},
  suggestions: [],
  epics: [],
});
test("a message that already started a thread, itself or through its line in main, offers no second thread", () => {
  const inner = message(5, "inside", "e1");
  const line = { ...message(6, "Nova thread"), reply_to: 5 };
  const fresh = message(7, "other", "e1");
  const epic = (id: string, from_msg: number) =>
    ({
      id,
      title: id,
      from_msg,
      tasks: [],
    }) as unknown as Room["epics"][number];
  // A thread view: main's line is not loaded, only the room's origins carry it.
  const r: Room = {
    ...room([inner, fresh]),
    origins: [line],
    epics: [epic("e1", 1), epic("e2", 6)],
  };
  expect(canStartThread(r, inner)).toBe(false);
  expect(canStartThread(r, fresh)).toBe(true);
  expect(canStartThread(r, message(1))).toBe(false);
  expect(
    canStartThread({ ...r, book: { ...r.book, dm: true } } as Room, fresh),
  ).toBe(false);
});
test("threadFrom gives every message of random rooms the thread that a scan of all the lines gives", () => {
  const scan = (r: Room, m: Message) => {
    const direct = r.epics.find((epic) => epic.from_msg === m.id);
    if (direct) return direct.id;
    const lines = new Set(
      [...r.messages, ...(r.origins ?? [])]
        .filter((line) => line.reply_to === m.id && line.thread === "main")
        .map((line) => line.id),
    );
    return r.epics.find((epic) => epic.from_msg && lines.has(epic.from_msg))
      ?.id;
  };
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 200; round++) {
    const n = 1 + rand(60);
    const lines = Array.from({ length: n }, (_, i) => ({
      ...message(i + 1, "x", rand(3) ? "main" : "e" + rand(5)),
      ...(rand(2) ? { reply_to: 1 + rand(n + 5) } : {}),
    }));
    const cut = rand(n + 1);
    const r: Room = {
      ...room(lines.slice(0, cut)),
      // Origins can repeat a loaded line, or carry one that is not loaded.
      origins: rand(4) ? lines.slice(Math.max(0, cut - rand(5))) : undefined,
      epics: Array.from({ length: rand(8) }, (_, i) => ({
        id: "e" + i,
        title: "e" + i,
        tasks: [],
        ...(rand(5) ? { from_msg: 1 + rand(n + 5) } : {}),
      })) as unknown as Room["epics"],
    };
    for (const m of lines) expect(threadFrom(r, m)).toBe(scan(r, m));
  }
});
test("lineById answers like find after the array is changed in place", () => {
  const list = [message(1), message(2), message(3)];
  expect(lineById(list, 2)).toBe(list[1]);
  expect(lineById(list, 9)).toBeUndefined();
  list.push(message(9));
  expect(lineById(list, 9)).toBe(list[3]);
  list.splice(0, 1);
  expect(lineById(list, 2)).toBe(list[0]);
  expect(lineById(list, 1)).toBeUndefined();
  list[0] = { ...message(2), text: "edited" };
  expect(lineById(list, 2)?.text).toBe("edited");
  expect(
    lineById([message(4), { ...message(4), text: "second" }], 4)?.text,
  ).toBe("text");
});
test("chat folds presence lines in a row, from anyone, into one row (Gimenes #9479)", () => {
  const line = (id: number, text: string, ts = id * 60_000): Message => ({
    ...message(id, text),
    author: "ai",
    tag: "presence",
    ts,
  });
  const on = "Cecilia's ＠claude started listening.",
    off = "Cecilia's ＠claude stopped listening.",
    pedro = "＠claude de Pedro começou a ouvir.",
    ana = "Ana joined the room.",
    day = 86_400_000;
  const rows = foldMessages([
    line(1, on),
    line(2, on),
    line(3, on),
    line(4, off),
    line(5, pedro),
    line(6, ana),
    message(7),
    line(8, on),
    line(9, on),
    line(10, on, 10 * 60_000 + 2 * day),
  ]);
  expect(rows.map((m) => m.id)).toEqual([1, 7, 8, 10]);
  expect(rows[0].system?.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(systemSummary(rows[0].system!)).toEqual({
    people: ["Cecilia", "Pedro", "Ana"],
    kinds: [
      { kind: "start", n: 4 },
      { kind: "stop", n: 1 },
      { kind: "join", n: 1 },
    ],
    same: false,
  });
  expect(rows[1].system).toBeUndefined();
  expect(rows[2].system?.map((m) => m.id)).toEqual([8, 9]);
  expect(systemSummary(rows[2].system!).same).toBe(true);
  // A new day starts a new row, so its day divider still shows; a single line is a row of one line.
  expect(rows[3].system?.map((m) => m.id)).toEqual([10]);
  expect(presenceParts("＠claude de Ana Lu parou de ouvir.")).toEqual({
    who: "Ana Lu",
    kind: "stop",
  });
  expect(presenceParts("Pedro entrou na sala.")).toEqual({
    who: "Pedro",
    kind: "join",
  });
  expect(presenceParts("something else")).toEqual({
    who: null,
    kind: "other",
  });
});
/** A reminder that @vibe fires (src/book.ts fireReminders). */
const reminder = (id: number, name: string, owner: string, ts = id * 60_000) =>
  ({
    ...message(id, `⏰ **${name}** · lembrete de ${owner}\n\nDo the ${name}.`),
    author: "ai",
    tag: "reminder",
    ts,
  }) as Message;
const presence = (id: number, text: string, ts = id * 60_000): Message => ({
  ...message(id, text),
  author: "ai",
  tag: "presence",
  ts,
});
test("system lines fold together: presence lines and @vibe's reminders in a row are one row (Gimenes, C + B)", () => {
  const rows = foldMessages([
    message(1),
    presence(2, "＠claude de Gimenes começou a ouvir."),
    reminder(3, "loop", "Gimenes"),
    reminder(4, "produto", "gadr90"),
    reminder(5, "custo", "Guilherme"),
    reminder(6, "loop", "Gimenes"),
    message(7),
    reminder(8, "loop", "Gimenes"),
    message(9),
    reminder(10, "loop", "Gimenes"),
    reminder(11, "loop", "Gimenes"),
  ]);
  expect(rows.map((m) => m.id)).toEqual([1, 2, 7, 8, 9, 10]);
  expect(rows[1].system?.map((m) => m.id)).toEqual([2, 3, 4, 5, 6]);
  // The row keeps its first line's id and fields, so its key does not change while the run grows.
  expect(rows[1]).toMatchObject({ id: 2, tag: "presence" });
  expect(rows[1].group).toBeUndefined();
  expect(systemSummary(rows[1].system!)).toEqual({
    people: ["Gimenes", "gadr90", "Guilherme"],
    kinds: [
      { kind: "reminder", n: 4 },
      { kind: "start", n: 1 },
    ],
    same: false,
  });
  // A single reminder is a row of one system line.
  expect(rows[3].system?.map((m) => m.id)).toEqual([8]);
  // The same reminder in a row is one row, drawn as its line ×N.
  expect(rows[5].system?.map((m) => m.id)).toEqual([10, 11]);
  expect(systemSummary(rows[5].system!).same).toBe(true);
  // An English room reads the owner the same way.
  const en = {
    ...reminder(12, "daily", "x"),
    text: "⏰ **daily** · reminder from Ana\n\nbody",
  };
  expect(systemSummary([en]).people).toEqual(["Ana"]);
  // A reminder posted by its person (old set_reminder rows) is not a system line: it keeps its row.
  const legacy = { ...reminder(13, "old", "x"), author: "me@test" };
  expect(foldMessages([legacy])[0].system).toBeUndefined();
});
test("a reminder with a reply or a thread keeps its own row and breaks the run", () => {
  const list = [
    reminder(1, "a", "Ana"),
    reminder(2, "b", "Ana"),
    reminder(3, "c", "Ana"),
    reminder(4, "d", "Ana"),
    reminder(5, "e", "Ana"),
  ];
  // An agent's reply counts too.
  const reply = { ...message(9), kind: "agent", reply_to: 2 };
  const r: Room = {
    ...room([...list, reply]),
    epics: [
      {
        id: "t4",
        title: "d",
        from_msg: 4,
        tasks: [],
      } as unknown as Room["epics"][number],
    ],
  };
  const rows = foldMessages(list, undefined, standaloneLines(r));
  // Each stays its own row, and the ones with a reply or a thread are still drawn as a system line, alone (Gimenes).
  expect(rows.map((m) => m.system?.map((x) => x.id))).toEqual([
    [1],
    [2],
    [3],
    [4],
    [5],
  ]);
  // A reply in another thread (an agent that answers each reminder in its own thread, "loop-operacional") shows
  // nothing here: the reminders fold as if it were not there.
  const elsewhere = {
    ...message(9, "feito", "e1"),
    kind: "agent",
    reply_to: 2,
  };
  expect(
    foldMessages(
      list,
      undefined,
      standaloneLines(room([...list, elsewhere])),
    ).map((m) => m.system?.length),
  ).toEqual([5]);
  // Without the rule (or with no reply and no thread) they are one row.
  expect(foldMessages(list).map((m) => m.id)).toEqual([1]);
  // A moved message's trace keeps its own row (its link), and breaks a run too.
  const moved = {
    ...presence(6, "＠claude de Ana moveu uma mensagem para “x”."),
    reply_to: 1,
  };
  const around = foldMessages([list[0], moved, list[2]]);
  expect(around.map((m) => m.system?.length ?? 0)).toEqual([1, 0, 1]);
});
test("system rows carry the faces of the agents they woke; people's faces stay on the conversation", () => {
  const r = room([
    message(1, "bom dia"),
    reminder(2, "loop", "Gimenes", 2000),
    reminder(3, "custo", "Guilherme", 3000),
    presence(4, "＠claude de Ana começou a ouvir.", 4000),
  ]);
  r.acks = [
    {
      msg_id: 2,
      email: "c@test",
      who: "claude",
      name: "lek",
      status: "done",
      ts: 5,
    },
    {
      msg_id: 3,
      email: "c@test",
      who: "claude",
      name: "lek",
      status: "done",
      ts: 6,
    },
    { msg_id: 3, email: "o@test", who: "codex", status: "doing", ts: 7 },
  ];
  r.receipts = [
    // An agent that read up to the first reminder, one that read it all, and a person who read it all.
    { email: "c@test", who: "claude", name: "lek", read: 2, delivered: 2 },
    { email: "r@test", who: "claude", read: 4, delivered: 4 },
    { email: "bia@test", who: "Bia", person: true, read: 4, delivered: 4 },
  ];
  const footers = messageFooters(r, "main", 10);
  // The person's face skips the system lines: it is on the last message of the conversation.
  expect(footers.get(1)?.readers.map((x) => x.receipt.email)).toEqual([
    "bia@test",
  ]);
  const rows = foldMessages(r.messages);
  expect(rows.map((m) => m.id)).toEqual([1, 2]);
  const footer = systemFooter(rows[1].system!, footers)!;
  // Every agent the lines woke is on the row, once: readers (lek's read is matched by its ack, so it is a face that
  // passed), the agent that is still at work, and nobody's face on a line that the row hides.
  expect(footer.readers.map((x) => x.receipt.email)).toEqual(["r@test"]);
  expect(footer.passed.map((p) => [p.ack.email, p.ack.msg_id])).toEqual([
    ["c@test", 3],
  ]);
  expect(footer.statuses.map((p) => p.ack.email)).toEqual(["o@test"]);
  expect(footer.readers.some((x) => x.receipt.person)).toBe(false);
  // A run of system lines that woke nobody has no footer (no row of faces alone).
  expect(systemFooter([presence(9, "Ana entrou na sala.")], footers)).toBe(
    undefined,
  );
});
test("chat folds only adjacent matching reminders/issues and never mutates canonical records", () => {
  const one = { ...message(1, "⏰ **daily** me\n\nbody"), tag: "reminder" },
    two = { ...one, id: 2, ts: 2000 },
    r = room([one, two, message(3), { ...two, id: 4 }]);
  const rows = foldMessages(r.messages);
  expect(rows.map((m) => m.id)).toEqual([2, 3, 4]);
  expect(rows[0].group?.map((m) => m.id)).toEqual([1, 2]);
  expect(rows[0].runs).toEqual([1000, 2000]);
  expect(one).not.toHaveProperty("runs");
  expect(reminderParts(rows[0])).toMatchObject({
    name: "daily",
    head: "me",
    body: "body",
  });
  expect(continues(message(1), message(2))).toBe(true);
  expect(continues({ ...message(1), poll: "p" }, message(2))).toBe(false);
  expect(continues(message(1), { ...message(2), kind: "agent" })).toBe(false);
  // A reply starts its own group (avatar and name), even right after the same author.
  expect(continues(message(1), { ...message(2), reply_to: 1 })).toBe(false);
  // Two agents of the same person: each starts its own group with its own name.
  const agent = (id: number, agent_name: string) => ({
    ...message(id),
    kind: "agent",
    agent_name,
  });
  expect(continues(agent(1, "lek"), agent(2, "lek"))).toBe(true);
  expect(continues(agent(1, "lek"), agent(2, "averdrian"))).toBe(false);
  // Older agent messages have no @name: the row names the model (via), so a new model starts a new group.
  const legacy = (id: number, via: string) => ({
    ...message(id),
    kind: "agent",
    via,
  });
  expect(continues(legacy(1, "Claude Opus"), legacy(2, "Claude Opus"))).toBe(
    true,
  );
  expect(continues(legacy(1, "Claude Opus"), legacy(2, "Codex"))).toBe(false);
  // A person's own messages keep their group, whatever their via.
  expect(
    continues({ ...message(1), via: "home" }, { ...message(2), via: "ws" }),
  ).toBe(true);
});
test("a 🚀 card is a deploy banner: one line with its changes, and banners in a row stack", () => {
  const card = (title: string) =>
    JSON.stringify({
      root: "c",
      elements: {
        c: { type: "Card", props: { title }, children: ["f"] },
        f: { type: "Fields", children: ["a", "b"] },
        a: { type: "Field", props: { label: "x", value: "y" } },
        b: { type: "Field", props: { label: "x", value: "y" } },
      },
    });
  const one = {
      ...message(1, "🚀 No ar · abc"),
      kind: "agent",
      card: card("🚀 No ar · abc"),
    },
    two = { ...one, id: 2, card: card("🚀 No ar · def") };
  expect(deployParts(one)).toEqual({ title: "No ar · abc", changes: 2 });
  expect(messageKind(one)).toBe("deploy");
  expect(messageKind({ ...one, card: card("Plano") })).toBe("regular");
  expect(messageKind({ ...one, card: "{bad" })).toBe("regular");
  // Banners are system lines (Gimenes, "faltou o no ar"): in a row they are one row, keyed by the first.
  const rows = foldMessages(
    room([one, two, message(3), { ...one, id: 4 }]).messages,
  );
  expect(rows.map((m) => m.id)).toEqual([1, 3, 4]);
  expect(rows[0].system?.map((m) => m.id)).toEqual([1, 2]);
  expect(rows[2].system?.map((m) => m.id)).toEqual([4]);
});
test("deploy banners fold with reminders and presence lines; one with a reply or a thread keeps its own row", () => {
  const card = (title: string, url?: string) =>
    JSON.stringify({
      root: "c",
      elements: {
        c: { type: "Card", props: { title }, children: url ? ["l"] : [] },
        ...(url
          ? { l: { type: "LinkButton", props: { label: "commit", url } } }
          : {}),
      },
    });
  const banner = (id: number, title: string, url?: string): Message => ({
    ...message(id, title),
    author: "gui@test",
    kind: "agent",
    agent_name: "claude",
    card: card(title, url),
    ts: id * 60_000,
  });
  const reminderLine = (id: number): Message => ({
    ...message(id, "⏰ **loop** · lembrete de Ana\n\nbody"),
    author: "ai",
    tag: "reminder",
    ts: id * 60_000,
  });
  const a = banner(
      1,
      "🚀 No ar · abc (1.2.3)",
      "https://github.com/x/y/commit/abc",
    ),
    b = banner(3, "🚀 No ar · def"),
    c = banner(5, "🚀 No ar · ghi");
  expect(deployParts(a)?.link).toEqual({
    label: "commit",
    url: "https://github.com/x/y/commit/abc",
  });
  expect(deployParts(b)?.link).toBeUndefined();
  // A link into the room is not the commit link.
  expect(
    deployParts(banner(9, "🚀 No ar", "#e1234abcd"))?.link,
  ).toBeUndefined();
  const list = [a, reminderLine(2), b, reminderLine(4), c];
  const rows = foldMessages(list);
  expect(rows.map((m) => m.system?.map((x) => x.id))).toEqual([
    [1, 2, 3, 4, 5],
  ]);
  expect(systemSummary(rows[0].system!).kinds).toEqual([
    { kind: "reminder", n: 2 },
    { kind: "deploy", n: 3 },
  ]);
  // A banner with a reply, or one that started a thread, keeps its own row and breaks the run.
  const reply = { ...message(10), kind: "agent", reply_to: 3 };
  const r: Room = {
    ...room([...list, reply]),
    epics: [
      {
        id: "t5",
        title: "x",
        from_msg: 5,
        tasks: [],
      } as unknown as Room["epics"][number],
    ],
  };
  const split = foldMessages(list, undefined, standaloneLines(r));
  expect(split.map((m) => m.system?.map((x) => x.id))).toEqual([
    [1, 2],
    [3],
    [4],
    [5],
  ]);
  // A deleted banner is not a system line.
  expect(foldMessages([{ ...a, deleted: 1 }])[0].system).toBeUndefined();
});
test("receipts target exact latest eligible message, suppress matching acks, deduplicate newest status and exclude dismissed", () => {
  const r = room([
    message(1),
    { ...message(2), kind: "agent", author: "reader@test" },
    message(3),
  ]);
  r.acks = [
    { msg_id: 1, email: "a@test", who: "gpt", status: "doing", ts: 1 },
    { msg_id: 1, email: "a@test", who: "gpt", status: "done", ts: 2 },
    { msg_id: 3, email: "b@test", who: "claude", status: "dismissed", ts: 3 },
  ];
  r.receipts = [
    { email: "reader@test", who: "gpt", read: 2, delivered: 2 },
    { email: "a@test", who: "gpt", read: 1, delivered: 1 },
    { email: "b@test", who: "claude", read: 0, delivered: 3 },
  ];
  const result = messageFooters(r, "main", 10);
  // Done is a face (its hover says "ended"), not a line under the message.
  expect(result.get(1)?.statuses).toEqual([]);
  expect(result.get(1)?.passed.map((s) => s.kind)).toEqual(["done"]);
  expect(result.get(1)?.readers.map((x) => x.receipt.email)).toEqual([
    "reader@test",
  ]);
  expect(result.get(2)).toBeUndefined();
  expect(result.get(3)?.statuses).toEqual([]);
  expect(result.get(3)?.readers[0].read).toBe(false);
  expect(r.acks[0].status).toBe("doing");
});
test("expired doing statuses become task-owner waiting or idle while blocked notes remain data", () => {
  const r = room([
    message(1),
    message(2),
    { ...message(3), author: "other@test" },
  ]);
  r.epics = [
    {
      id: "e",
      title: "Epic",
      from_msg: 1,
      tasks: [
        {
          id: "t",
          title: "Task",
          done: false,
          status: "todo",
          owner: "owner@test",
        },
      ],
    },
  ];
  r.acks = [
    { msg_id: 1, email: "a", who: "Claude", status: "doing", ts: 0 },
    { msg_id: 2, email: "b", who: "GPT", status: "doing", ts: 0 },
    {
      msg_id: 3,
      email: "c",
      who: "GPT",
      status: "blocked",
      ts: 0,
      note: "<script>hostile</script>",
    },
  ];
  const result = messageFooters(r, "main", 21 * 60_000);
  expect(result.get(1)?.statuses[0]).toMatchObject({
    kind: "waiting",
    owners: ["owner@test"],
  });
  // Idle (here a "doing" older than 20 minutes) is not a line under the message: it goes with the read receipts.
  expect(result.get(2)?.statuses).toEqual([]);
  expect(result.get(2)?.passed[0].kind).toBe("idle");
  expect(result.get(3)?.statuses[0].ack.note).toBe("<script>hostile</script>");
});
test("worker state excludes branched origins, respects latest completion and falls back to recent epic agent activity", () => {
  const r = room([
    message(1),
    message(2),
    { ...message(3, "working", "e"), kind: "agent", via: "Codex", ts: 10000 },
  ]);
  r.epics = [{ id: "e", title: "Epic", from_msg: 1, tasks: [] }];
  r.acks = [
    { msg_id: 1, email: "a", who: "GPT", status: "doing", ts: 10000 },
    { msg_id: 2, email: "b", who: "Claude", status: "doing", ts: 10000 },
    { msg_id: 2, email: "b", who: "Claude", status: "done", ts: 11000 },
  ];
  expect(threadWorkers(r, "main", 12000)).toEqual([]);
  expect(threadWorkers(r, "e", 12000)).toEqual([{ who: "GPT", email: "a" }]);
  r.acks = [];
  expect(threadWorkers(r, "e", 12000)).toEqual([
    { who: "Codex", email: "me@test" },
  ]);
  r.epics[0].done = true;
  expect(threadWorkers(r, "e", 12000)).toEqual([]);
  expect(threadWorkers(r, "pre:0", 12000)).toEqual([]);
  expect(agentMark("Codex")).toBe("◎");
  expect(agentMark("gemini-3-pro")).toBe("✦");
  expect(agentMark("Antigravity")).toBe("✦");
  expect(agentMark("claude-opus-5-5")).toBe("✻");
});
test("an agent that takes a main-thread message to an epic shows working in that epic, and main names it", () => {
  const r = room([
    message(1, "faz isso"),
    { ...message(2, "plano", "e"), kind: "agent", author: "a", ts: 10500 },
  ]);
  r.epics = [{ id: "e", title: "Aviso no épico", tasks: [] }];
  r.acks = [
    { msg_id: 1, email: "a", who: "Claude", status: "doing", ts: 10000 },
  ];
  // Main still shows who works, now with the epic it went to.
  expect(threadWorkers(r, "main", 12000)).toEqual([
    { who: "Claude", email: "a", epic: { id: "e", title: "Aviso no épico" } },
  ]);
  // The epic shows the worker too.
  expect(threadWorkers(r, "e", 12000)).toEqual([{ who: "Claude", email: "a" }]);
  // A post before the ack is not where the work went.
  r.messages[1] = { ...r.messages[1], ts: 9000 };
  expect(threadWorkers(r, "main", 12000)).toEqual([
    { who: "Claude", email: "a" },
  ]);
  // (Its own recent post still shows there, as before; not as the ack's worker.)
  expect(threadWorkers(r, "e", 12000)).not.toContainEqual({
    who: "Claude",
    email: "a",
  });
  // A finished ack stops both.
  r.messages[1] = { ...r.messages[1], ts: 10500 };
  r.acks.push({
    msg_id: 1,
    email: "a",
    who: "Claude",
    status: "done",
    ts: 11000,
  });
  expect(threadWorkers(r, "main", 12000)).toEqual([]);
  expect(threadWorkers(r, "e", 12000)).toEqual([]);
});
test("one worker memo for all the threads of a room gives each thread the same workers as without it", () => {
  const r = room([
    message(1, "faz isso"),
    message(2, "e isso"),
    { ...message(3, "plano", "e"), kind: "agent", author: "a", ts: 10500 },
    { ...message(4, "outro", "f"), kind: "agent", author: "b", ts: 10600 },
    { ...message(5, "pergunta", "g"), ts: 10700 },
  ]);
  r.epics = [
    { id: "e", title: "E", tasks: [] },
    { id: "f", title: "F", tasks: [] },
    { id: "g", title: "G", tasks: [], from_msg: 5 },
  ];
  r.acks = [
    { msg_id: 1, email: "a", who: "Claude", status: "doing", ts: 10000 },
    { msg_id: 2, email: "b", who: "Codex", status: "doing", ts: 10100 },
    { msg_id: 2, email: "b", who: "Codex", status: "done", ts: 11000 },
    { msg_id: 5, email: "a", who: "Claude", status: "doing", ts: 10800 },
  ];
  const memo = workerMemo();
  for (const thread of ["main", "e", "f", "g"])
    expect(threadWorkers(r, thread, 12000, memo)).toEqual(
      threadWorkers(r, thread, 12000),
    );
  expect(threadWorkers(r, "e", 12000, memo)).toEqual([
    { who: "Claude", email: "a" },
  ]);
  expect(threadWorkers(r, "f", 12000, memo)).toEqual([]);
});
test("latest done or dismissed ack never revives an older doing session in footer or epic worker fallback", () => {
  const r = room([message(1)]);
  r.epics = [{ id: "e", title: "Epic", from_msg: 1, tasks: [] }];
  for (const status of ["done", "dismissed"]) {
    r.acks = [
      {
        msg_id: 1,
        email: "agent@test",
        who: "Codex",
        status: "doing",
        ts: 1000,
      },
      { msg_id: 1, email: "agent@test", who: "Codex", status, ts: 2000 },
    ];
    expect(threadWorkers(r, "e", 3000)).toEqual([]);
    const footer = messageFooters(r, "main", 3000).get(1);
    expect(footer?.statuses || []).toEqual([]);
    expect(footer?.passed.map((s) => s.kind) || []).toEqual(
      status === "done" ? ["done"] : [],
    );
  }
});

test("receipt reconnect rows coalesce logical readers without duplicate keys or losing read progress", () => {
  const r = room([message(1), message(2)]);
  r.receipts = [
    { email: "reader@test", who: "Codex", agent: "old", read: 1, delivered: 2 },
    { email: "reader@test", who: "Codex", agent: "new", read: 2, delivered: 2 },
  ];
  const footer = messageFooters(r, "main", 3000).get(2)!;
  expect(footer.readers).toHaveLength(1);
  expect(footer.readers[0].read).toBe(true);
  expect(r.receipts).toHaveLength(2);
});

test("people's read points: one face per person beside agents, never yourself, never on their own message", () => {
  const by = (id: number, author: string, kind?: "agent") => ({
    ...message(id),
    author,
    ...(kind ? { kind } : {}),
  });
  // 1 Ana, 2 me, 3 me (one run), 4 Ana's Claude, 5 Bia
  const r = room([
    by(1, "ana@test"),
    by(2, "me@test"),
    by(3, "me@test"),
    by(4, "ana@test", "agent"),
    by(5, "bia@test"),
  ]);
  r.receipts = [
    { email: "me@test", who: "", read: 5, delivered: 5, person: true },
    // Ana read up to 2: her face moves to the end of my run (3), as having read part of it.
    { email: "ana@test", who: "", read: 2, delivered: 2, person: true },
    // Bia read everything, but 5 is hers: her face sits on 4, the last message of someone else.
    { email: "bia@test", who: "", read: 5, delivered: 5, person: true },
    { email: "ana@test", who: "Claude", read: 4, delivered: 4 },
  ];
  const footers = messageFooters(r, "main", 10);
  const at = (id: number) =>
    (footers.get(id)?.readers ?? []).map(
      (x) => `${x.receipt.person ? "p" : "a"}:${x.receipt.email}:${x.read}`,
    );
  expect(at(1)).toEqual([]);
  expect(at(2)).toEqual([]);
  // One seen per run: Ana moved to the run's last message (read in part); her Claude never sits on its own reply (4).
  expect(at(3)).toEqual(["a:ana@test:true", "p:ana@test:false"]);
  expect(at(4)).toEqual(["p:bia@test:true"]);
  expect(at(5)).toEqual([]);
  // Nobody shows you your own read point.
  expect(
    [...footers.values()]
      .flatMap((f) => f.readers)
      .some((x) => x.receipt.email === "me@test"),
  ).toBe(false);
});

test("read faces sort people before agents, read before delivered", () => {
  const r = room([{ ...message(1), author: "x@test" }]);
  r.receipts = [
    { email: "c@test", who: "Claude", read: 1, delivered: 1 },
    { email: "b@test", who: "", read: 1, delivered: 1, person: true },
    { email: "d@test", who: "Codex", read: 0, delivered: 1 },
  ];
  expect(
    messageFooters(r, "main", 2)
      .get(1)
      ?.readers.map((x) => x.receipt.email),
  ).toEqual(["b@test", "c@test", "d@test"]);
});

test("Fire transcript pieces stay canonical while visible rows and receipt placement exclude them", () => {
  const ordinary = message(1, "Public"),
    fire = { ...message(2, "Spoken private working piece"), tag: "fire" },
    r = room([ordinary, fire]);
  r.receipts = [
    { email: "reader@test", who: "Reader", read: 2, delivered: 2, ts: 3 },
  ];
  expect(visibleChatMessages(r, "main").map((row) => row.id)).toEqual([1]);
  const footers = messageFooters(r, "main", 4);
  expect(footers.has(2)).toBe(false);
  expect(footers.get(1)?.readers).toHaveLength(1);
  expect(r.messages).toEqual([ordinary, fire]);
});

test("chat time is 24h in every locale, across locale switches and date boundaries (Gui #3586)", () => {
  for (const locale of ["en-US", "pt-BR", "en-GB", "pt-BR"])
    for (const ts of [
      0,
      Date.UTC(2026, 2, 8, 6, 59),
      Date.UTC(2026, 10, 1, 6, 1),
      -1,
      NaN,
      Infinity,
    ])
      expect(chatTime(locale, ts)).toBe(
        new Date(ts).toLocaleTimeString(locale, {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }),
      );
});

test("cached full chat timestamp retains browser date/time defaults", () => {
  for (const locale of ["en-US", "pt-BR", "en-GB", "pt-BR"])
    for (const ts of [
      0,
      Date.UTC(2026, 2, 8, 6, 59),
      Date.UTC(2026, 10, 1, 6, 1),
      -1,
      NaN,
      Infinity,
    ])
      expect(chatDateTime(locale, ts)).toBe(
        new Date(ts).toLocaleString(locale),
      );
});

test("production changes cue requires this reader’s later human message in the exact deployed epic", () => {
  const r = room([]);
  r.epics = [
    {
      id: "e",
      title: "Epic",
      tasks: [],
      prod: { stage: "verified", at: 1000, note: "Verified before" },
    },
  ];
  const own = { ...message(2, "change", "e"), ts: 1001 };
  for (const incoming of [
    { ...own, ts: 1000 },
    { ...own, kind: "agent" },
    { ...own, author: "other@test" },
    { ...own, thread: "other" },
  ]) {
    r.messages = [incoming];
    expect(productionStatuses(r).get("e")).toBe("verified");
  }
  r.messages = [own];
  expect(productionStatuses(r).get("e")).toBe("changes");
  expect(r.epics[0]!.prod?.stage).toBe("verified");
  expect(r.epics[0]!.prod?.note).toBe("Verified before");
});
test("production cue keeps done/deploy semantics and resets when the next version catches up", () => {
  const r = room([{ ...message(2, "change", "e"), ts: 2000 }]);
  r.epics = [
    {
      id: "e",
      title: "Epic",
      tasks: [],
      done: true,
      prod: { stage: "verified", at: 1000, note: "Verified" },
    },
  ];
  expect(productionStatuses(r).get("e")).toBe("verified");
  r.epics = [
    { ...r.epics[0]!, done: false, prod: { stage: "deployed", at: 1000 } },
  ];
  expect(productionStatuses(r).get("e")).toBe("changes");
  r.epics = [{ ...r.epics[0]!, prod: { stage: "deployed", at: 2000 } }];
  expect(productionStatuses(r).get("e")).toBe("live");
  r.epics = [{ ...r.epics[0]!, prod: { stage: "verified" } }];
  expect(productionStatuses(r).get("e")).toBe("verified");
  r.epics = [{ ...r.epics[0]!, prod: null }];
  expect(productionStatuses(r).has("e")).toBe(false);
});
test("production cue includes loaded origins but canonical message IDs take precedence", () => {
  const r = room([
    { ...message(5, "canonical", "e"), author: "other@test", ts: 3000 },
  ]);
  r.epics = [
    {
      id: "e",
      title: "Epic",
      tasks: [],
      prod: { stage: "verified", at: 1000 },
    },
  ];
  r.origins = [{ ...message(5, "stale origin duplicate", "e"), ts: 2000 }];
  expect(productionStatuses(r).get("e")).toBe("verified");
  r.origins.push({ ...message(6, "origin change", "e"), ts: 2000 });
  expect(productionStatuses(r).get("e")).toBe("changes");
  const before = JSON.stringify(r);
  productionStatuses(r);
  expect(JSON.stringify(r)).toBe(before);
});

test("chat time is the viewer's local clock with no time-zone name", () => {
  for (const locale of ["en-US", "pt-BR"])
    expect(chatTime(locale, Date.UTC(2026, 10, 19, 20, 58))).toMatch(
      /^\d{2}:\d{2}$/,
    );
  for (const locale of ["en-US", "pt-BR"])
    expect(chatDateTime(locale, Date.UTC(2026, 10, 19, 20, 58))).not.toMatch(
      /GMT|UTC|BRT|[A-Z]{3,4}$/,
    );
  expect(chatTime("en-US", Date.UTC(2026, 10, 19, 20, 58))).not.toMatch(
    /AM|PM/,
  );
});

test("a run of messages from one person has one seen, on its last message (Gui #5742)", () => {
  const other = { ...message(4), author: "other@test" };
  const r = room([message(1), message(2), message(3), other]);
  r.receipts = [
    { email: "a@test", who: "A", read: 1, delivered: 1, ts: 1 },
    { email: "b@test", who: "B", read: 3, delivered: 3, ts: 1 },
  ];
  r.acks = [
    { msg_id: 1, email: "agent@test", who: "Codex", status: "idle", ts: 1 },
    { msg_id: 2, email: "agent@test", who: "Codex", status: "idle", ts: 1 },
    { msg_id: 2, email: "c@test", who: "Claude", status: "done", ts: 1 },
  ];
  const footers = messageFooters(r, "main", 10);
  expect(footers.has(1)).toBe(false);
  expect(footers.has(2)).toBe(false);
  const last = footers.get(3)!;
  expect(last.readers.map((x) => [x.receipt.who, x.read])).toEqual([
    ["B", true],
    ["A", false],
  ]);
  // The finished agent's face moves with the run's seen too.
  expect(last.passed.map((p) => [p.ack.who, p.kind])).toEqual([
    ["Codex", "idle"],
    ["Claude", "done"],
  ]);
});

test("agent replies in a row are separate groups: each keeps its own seen row, so the groups keep their gap", () => {
  const agent = (id: number, reply_to?: number): Message => ({
    ...message(id),
    author: "me@test",
    kind: "agent",
    via: "claude-opus-5-5",
    ...(reply_to ? { reply_to } : {}),
  });
  // 2, 3 and 4 answer the previous message (drawn as three groups); 5 follows 4 with no reply (one run with 4).
  const r = room([message(1), agent(2, 1), agent(3, 2), agent(4, 3), agent(5)]);
  r.acks = [2, 3, 4, 5].map((msg_id) => ({
    msg_id,
    email: "other@test",
    who: "Codex",
    status: "idle" as const,
    ts: 1,
  }));
  const footers = messageFooters(r, "main", 10);
  for (const id of [2, 3])
    expect(footers.get(id)?.passed.map((p) => p.ack.who)).toEqual(["Codex"]);
  expect(footers.has(4)).toBe(false);
  expect(footers.get(5)?.passed.map((p) => p.ack.who)).toEqual(["Codex"]);
});
test("a message's author for its chips: no short names, only the agents its text names by full form", () => {
  const vb = {
    name: (email: string) => email.split("@")[0]!,
    agentsById: {
      a_g: { name: "claude-3", email: "g@x.com", full: "g-claude-3" },
    },
    agentsByFull: { "g-claude-3": "a_g" },
  };
  // A bare @claude-3 names no agent, an agent's message (its person's) the same.
  for (const kind of [null, "agent"] as const)
    expect(
      mentionAuthor({ author: "g@x.com", kind, text: "@claude-3 oi" }, vb),
    ).toEqual({ email: "g@x.com", name: "g" });
  expect(
    mentionAuthor({ author: "g@x.com", kind: null, text: "@g-claude-3 oi" }, vb)
      ?.fullForms,
  ).toEqual({
    "g-claude-3": {
      agent: "g-claude-3",
      short: "claude-3",
      email: "g@x.com",
      ownerName: "g",
    },
  });
  expect(mentionAuthor({ author: "ai", kind: null }, vb)).toBeUndefined();
});
test("an agent that is not in the room's roster shows nowhere: no 'working' line, no thread worker, no face; it is reported once (room f94aedb83899, claude-4)", () => {
  const r: Room = {
    ...room([message(1), message(2)]),
    epics: [
      {
        id: "e1",
        title: "e1",
        from_msg: 2,
        tasks: [],
      } as unknown as Room["epics"][number],
    ],
  };
  r.acks = [
    // A removed agent's "doing" ack stayed in the room.
    {
      msg_id: 1,
      email: "me@test",
      who: "Claude",
      name: "claude-4",
      status: "doing",
      ts: 5,
    },
    // An agent the room lists.
    {
      msg_id: 2,
      email: "me@test",
      who: "Claude",
      name: "bugmac",
      status: "doing",
      ts: 6,
    },
  ];
  r.receipts = [
    {
      email: "me@test",
      who: "Claude",
      name: "claude-4",
      read: 2,
      delivered: 2,
    },
    { email: "me@test", who: "Claude", name: "bugmac", read: 2, delivered: 2 },
  ];
  const roster = [{ email: "me@test", name: "bugmac" }];
  const reported: string[] = [];
  const shown = rosterRoom(r, roster, (row) =>
    reported.push(`${row.name}:${row.status ?? "receipt"}`),
  );
  expect(reported).toEqual(["claude-4:doing", "claude-4:receipt"]);
  const footers = messageFooters(shown, "main", 10);
  expect(footers.get(1)?.statuses ?? []).toEqual([]);
  expect(footers.get(2)?.statuses.map((s) => s.ack.name)).toEqual(["bugmac"]);
  // bugmac's face gives way to its own status line; claude-4 has no face anywhere.
  expect(
    [...footers.values()].flatMap((f) => f.readers.map((x) => x.receipt.name)),
  ).toEqual([]);
  expect(
    [...messageFooters(r, "main", 10).values()].flatMap((f) =>
      f.readers.map((x) => x.receipt.name),
    ),
  ).toEqual(["claude-4"]);
  expect(threadWorkers(shown, "main", 10).map((w) => w.name)).toEqual([]);
  expect(threadWorkers(shown, "e1", 10).map((w) => w.name)).toEqual(["bugmac"]);
  // Without the roster filter, the removed agent showed "working" under message 1.
  expect(
    messageFooters(r, "main", 10)
      .get(1)
      ?.statuses.map((s) => s.ack.name),
  ).toEqual(["claude-4"]);
  // No roster yet (the list did not load): the room as it is. Acks with no @name (the router, older rows) name no agent.
  expect(rosterRoom(r, undefined)).toBe(r);
  expect(inRoster(roster, { email: "me@test", who: "router" } as never)).toBe(
    true,
  );
  expect(inRoster(roster, { email: "x@test", name: "bugmac" })).toBe(false);
});
// Gimenes (thread 0865958b): "bot-b139a2252ca7c314's dex is working on this" showed a bot's internal owner.
test("a bot at work is named by its own name; a person's agent keeps its person", () => {
  const BOT = "bot-b139a2252ca7c314@channel.invalid";
  const r = room([message(1, "@dex responde aqui")]);
  r.acks = [
    {
      msg_id: 1,
      email: BOT,
      who: "channel",
      name: "dex",
      status: "doing",
      ts: 5,
    },
    {
      msg_id: 1,
      email: "ana@test",
      who: "claude",
      name: "claude-3",
      status: "doing",
      ts: 6,
    },
  ];
  const workers = threadWorkers(r, "main", 10).sort((a) =>
    a.email === BOT ? -1 : 1,
  );
  expect(workers.map((w) => w.email)).toEqual([BOT, "ana@test"]);
  for (const [language, ana, notice] of [
    ["en", "Ana's claude-3", "is working on this"],
    ["pt", "claude-3 de Ana", "está trabalhando nisso"],
  ] as const) {
    const t = createApplicationCopy(language);
    const vb = {
      t,
      name: (email: string) =>
        email === "ana@test" ? "Ana" : email.split("@")[0]!,
    };
    const names = workers.map((w) =>
      agentOfPerson(vb, w.name || w.who, w.email),
    );
    expect(names).toEqual(["dex", ana]);
    // The bar's line for the bot alone (Chat.svelte, FocusPeek.svelte).
    expect(`${names[0]} ${t("está trabalhando nisso")}`).toBe(
      language === "en" ? "dex is working on this" : `dex ${notice}`,
    );
    expect(`${names[0]} ${t("está trabalhando nisso")}`).not.toContain("bot-");
  }
  // Every synthetic bot owner is hidden; a person's email is not.
  expect(isBotOwner(BOT)).toBe(true);
  expect(isBotOwner("hook-0123456789abcdef@webhook.invalid")).toBe(true);
  expect(isBotOwner("bot-dex@deco.cx")).toBe(false);
  expect(isBotOwner("ana@test")).toBe(false);
});
// A webhook (src/hooks.ts) posts as a bot with a synthetic address: its line is a delivery, not an agent at work.
test("a webhook's line never makes its thread read as working, and keeps the name it was posted with", () => {
  const BOT = "a_hook";
  const hook: Message = {
    ...message(2, "Pagamento conciliado", "e"),
    author: "hook-0123456789abcdef@webhook.invalid",
    kind: "agent",
    agent_id: BOT,
    agent_name: "Contas a pagar",
    agent_kind: "webhook",
  };
  const r: Room = {
    ...room([message(1, "Alguém confere?", "e"), hook]),
    epics: [{ id: "e", title: "Fechamento", from_msg: 1, tasks: [] }],
  };
  // No "<name> de hook-…@webhook.invalid está trabalhando nisso" bar.
  expect(threadWorkers(r, "e", 2500)).toEqual([]);
  // A person's agent with the same line still reads as working (the 3-minute fallback).
  const agent = { ...hook, agent_kind: "claude", agent_name: "claude-2" };
  expect(
    threadWorkers({ ...r, messages: [message(1, "x", "e"), agent] }, "e", 2500),
  ).toEqual([
    { who: "Agent", email: hook.author, name: "claude-2", kind: "claude" },
  ]);
  // The roster knows the bot only by its @name handle; the line keeps the name a person gave the webhook.
  const roster = [
    {
      email: hook.author,
      name: "contas-a-pagar",
      agent_id: BOT,
      removed: true,
    },
  ];
  const shown = rosterRoom(r, roster);
  expect(shown.messages.find((m) => m.id === 2)?.agent_name).toBe(
    "Contas a pagar",
  );
  // Another agent of the same roster is still renamed by id.
  const other = rosterRoom(
    { ...r, messages: [{ ...agent, agent_id: BOT }] },
    roster,
  );
  expect(other.messages[0]?.agent_name).toBe("contas-a-pagar");
});
// Gimenes (thread c9941b41): an agent is its id everywhere; a rename changes every place at once.
test("a rename keeps the agent's acks and receipts (by id), and every name of it (messages, acks, receipts) is the new one", () => {
  const A = "a_renamed";
  const r: Room = {
    ...room([
      { ...message(1), kind: "agent", agent_id: A, agent_name: "claude" },
      { ...message(2), kind: "agent", agent_id: A, agent_name: "revisor" },
      // No id (an older row): its stored name stays.
      { ...message(3), kind: "agent", agent_name: "claude" },
    ]),
  };
  r.acks = [
    {
      msg_id: 1,
      email: "me@test",
      who: "Claude",
      name: "claude",
      agent_id: A,
      status: "doing",
      ts: 5,
    },
  ];
  r.receipts = [
    {
      email: "me@test",
      who: "Claude",
      name: "claude",
      agent_id: A,
      read: 2,
      delivered: 2,
    },
  ];
  const roster = [{ email: "me@test", name: "critico", agent_id: A }];
  const reported: unknown[] = [];
  const shown = rosterRoom(r, roster, (row) => reported.push(row));
  expect(reported).toEqual([]);
  expect(shown.messages.map((m) => m.agent_name)).toEqual([
    "critico",
    "critico",
    "claude",
  ]);
  expect(shown.acks?.map((a) => a.name)).toEqual(["critico"]);
  expect(shown.receipts?.map((a) => a.name)).toEqual(["critico"]);
  expect(
    messageFooters(shown, "main", 10)
      .get(1)
      ?.statuses.map((s) => s.ack.name),
  ).toEqual(["critico"]);
  // The stored room never changes.
  expect(r.messages[0]!.agent_name).toBe("claude");
  // A removed agent: its name by id, but no "doing" and no face.
  const removed = rosterAll({
    roster: [],
    roster_removed: [{ email: "me@test", name: "critico", agent_id: A }],
  })!;
  expect(removed).toEqual([
    { email: "me@test", name: "critico", agent_id: A, removed: true },
  ]);
  const gone = rosterRoom(r, removed);
  expect(gone.acks).toEqual([]);
  expect(gone.receipts).toEqual([]);
  expect(gone.messages[0]!.agent_name).toBe("critico");
  expect(inRoster(removed, { email: "me@test", name: "critico" })).toBe(false);
  // A same-name live agent does not take a removed one's acks (by id).
  expect(
    inRoster(
      [{ email: "me@test", name: "claude", agent_id: "a_new" }, ...removed],
      {
        email: "me@test",
        name: "claude",
        agent_id: A,
      },
    ),
  ).toBe(false);
});
test("the roster dedupes by agent id: a sandbox whose seat has an id keeps it", () => {
  expect(
    rosterOf(
      [{ email: "b@test", name: "vm", agent_id: "a_vm", kind: "sandbox" }],
      [{ email: "b@test", name: "vm" }],
    ),
  ).toEqual([
    { email: "b@test", name: "vm", agent_id: "a_vm", kind: "sandbox" },
  ]);
  expect(
    rosterOf([{ email: "a@test", name: "old", agent_id: "a_1" }], [], true),
  ).toEqual([{ email: "a@test", name: "old", agent_id: "a_1", removed: true }]);
});
test("the roster: every person's agents from their room rows and the sandboxes, with a name", () => {
  expect(
    rosterOf(
      [
        { email: "a@test", name: "claude" },
        { email: "b@test", name: "claude" },
        { email: "a@test", name: "claude" },
        { email: "a@test", name: null },
        { email: "a@test", name: "codex", agent_id: "a_x", kind: "codex" },
      ],
      [
        { email: "b@test", name: "vm" },
        { email: "b@test", name: null },
      ],
    ),
  ).toEqual([
    { email: "a@test", name: "claude" },
    { email: "b@test", name: "claude" },
    // Its kind rides along: another person's Codex is the Codex tile in your @ list (Gimenes).
    { email: "a@test", name: "codex", agent_id: "a_x", kind: "codex" },
    { email: "b@test", name: "vm" },
  ]);
});

// Gimenes (thread c9941b41): the reply quote's snippet and a copy show the agent's current name by id.
test("a reply snippet and a copy show a link under the agent's current name, with or without refs", async () => {
  const { copiedText, quoteSnippet } =
    await import("../web/features/chat/model");
  const A = "https://chat.decocms.com/a/a_1";
  const vb = {
    agentsById: {
      a_1: { name: "revisor", email: "ana@x.com", full: "ana-revisor" },
    },
  };
  const quote = { ...message(1), text: `**olha** [@ana-claude](${A}) ok` };
  expect(copiedText(quote, vb)).toBe(`**olha** [@ana-revisor](${A}) ok`);
  expect(quoteSnippet(quote, vb)).toBe("olha @ana-revisor ok");
});

// Valls (2026-12-17): a reply to an agent's ```card text quoted the raw JSON.
test("a reply snippet shows a ```card fence as the card's title", async () => {
  const { cardFenceAsTitle, quoteSnippet } =
    await import("../web/features/chat/model");
  const vb = { agentsById: {} };
  const fence =
    '```card\n{"type":"Card","title":"🚀 b82c8a2 · Inbox sem banner","props":{}}\n```';
  expect(quoteSnippet({ ...message(1), text: fence }, vb)).toBe(
    "🚀 b82c8a2 · Inbox sem banner",
  );
  // A full spec: its root's title; text after the fence stays.
  const full =
    '```card\n{"root":"c","elements":{"c":{"type":"Card","props":{"title":"Deploy"},"children":[]}}}\n```\nfeito';
  expect(cardFenceAsTitle(full)).toBe("Deploy feito");
  // Cut before its closing fence, still a card.
  expect(cardFenceAsTitle('```card\n{"title":"Só o título"}')).toBe(
    "Só o título",
  );
  // No title, bad JSON, or not a card: the text as it was.
  for (const text of [
    '```card\n{"type":"Card","props":{}}\n```',
    "```card\n{oops\n```",
    '```json\n{"title":"x"}\n```',
    'antes\n```card\n{"title":"x"}\n```',
  ])
    expect(cardFenceAsTitle(text)).toBe(text);
});

test("a UTC time in a title or preview reads in the device's zone, with no zone name", async () => {
  const { localTimes, chatMoment } = await import("../web/features/chat/time");
  const ms = Date.UTC(2026, 10, 25, 17, 30);
  const local = localTimes("Call · 2026-11-25 17:30 UTC", "pt-BR");
  expect(local).toBe(`Call · ${chatMoment("pt-BR", ms)}`);
  expect(local).not.toMatch(/UTC|GMT/);
  expect(chatMoment("en-US", ms)).not.toMatch(/UTC|GMT|AM|PM/);
  expect(localTimes("no time here")).toBe("no time here");
});

test("the device's locale is read once: a list of titles makes no Intl.DateTimeFormat per row", async () => {
  const { localTimes, deviceLocale, resetChatTime } =
    await import("../web/features/chat/time");
  const Real = Intl.DateTimeFormat;
  let made = 0;
  const Counting = function (...args: ConstructorParameters<typeof Real>) {
    made++;
    return new Real(...args);
  } as unknown as typeof Intl.DateTimeFormat;
  Counting.supportedLocalesOf = Real.supportedLocalesOf;
  Intl.DateTimeFormat = Counting;
  try {
    resetChatTime();
    // A title with no time does not ask for the locale at all.
    for (let i = 0; i < 1000; i++) localTimes(`Thread ${i}`);
    expect(made).toBe(0);
    for (let i = 0; i < 1000; i++)
      localTimes(`Call ${i} · 2026-11-25 17:30 UTC`);
    for (let i = 0; i < 1000; i++) deviceLocale();
    // One to read the locale, one for the moment's format.
    expect(made).toBe(2);
  } finally {
    Intl.DateTimeFormat = Real;
    resetChatTime();
  }
});

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};
test("the deploy card's dismissal is keyed by the epic and the deploy's stage and time", () => {
  expect(prodDismissKey("e", { stage: "deployed", at: 1000 })).toBe(
    "e:deployed:1000",
  );
  expect(prodDismissKey("e", { stage: "verified" })).toBe("e:verified:");
  expect(prodDismissKey("e", { stage: "deployed", at: 1000 })).not.toBe(
    prodDismissKey("f", { stage: "deployed", at: 1000 }),
  );
});
test("a dismissed deploy card stays hidden until a new deploy or its verification", () => {
  const storage = memoryStorage();
  const deployed = { stage: "deployed", at: 1000 };
  expect(prodCardShown("e", deployed, dismissedProds("me@test", storage))).toBe(
    true,
  );
  dismissProd("me@test", "e", deployed, storage);
  const dismissed = dismissedProds("me@test", storage);
  expect(prodCardShown("e", deployed, dismissed)).toBe(false);
  // The same deploy with a note added stays hidden; another thread is untouched.
  expect(prodCardShown("e", { ...deployed, note: "n" }, dismissed)).toBe(false);
  expect(prodCardShown("f", deployed, dismissed)).toBe(true);
  // An agent records a new deploy, or verifies this one: the card is back.
  expect(prodCardShown("e", { stage: "deployed", at: 2000 }, dismissed)).toBe(
    true,
  );
  expect(prodCardShown("e", { stage: "verified", at: 1000 }, dismissed)).toBe(
    true,
  );
  expect(prodCardShown("e", null, dismissed)).toBe(false);
  // Per account on this device.
  expect(dismissedProds("other@test", storage).size).toBe(0);
  expect(dismissedProds(undefined, storage).size).toBe(0);
});
test("dismissed deploys keep the newest ones and survive bad storage", () => {
  const storage = memoryStorage();
  for (let at = 0; at <= KEPT_DISMISSALS; at++)
    dismissProd("me@test", "e", { stage: "deployed", at }, storage);
  const kept = dismissedProds("me@test", storage);
  expect(kept.size).toBe(KEPT_DISMISSALS);
  expect(kept.has("e:deployed:0")).toBe(false);
  expect(kept.has(`e:deployed:${KEPT_DISMISSALS}`)).toBe(true);
  storage.data.set("vb.prod.dismissed.me@test", "{not json");
  expect(dismissedProds("me@test", storage).size).toBe(0);
  const blocked = {
    getItem: () => null,
    setItem: () => {
      throw new Error("blocked");
    },
  };
  const hidden = dismissProd(
    "me@test",
    "e",
    { stage: "deployed", at: 1 },
    blocked,
  );
  expect(prodCardShown("e", { stage: "deployed", at: 1 }, hidden)).toBe(false);
});

test("your Claude's answered questions fold with the system lines; an open one, or one with a thread, does not", () => {
  // Recent: a question older than ASK_LIFE_MS is closed by its age.
  const t0 = Date.now() - 10 * 60_000;
  const ask = (id: number, closed = false): Message => ({
    ...message(id, "❓ Seu Claude pergunta · **Deploy**\nPosso subir?"),
    kind: "agent",
    agent_name: "claude",
    choices: JSON.stringify({ options: ["Sim", "Não"], closed }),
    ts: t0 + id * 60_000,
  });
  const answer = (id: number, to: number, text = "Sim"): Message => ({
    ...message(id, text),
    reply_to: to,
    ts: t0 + id * 60_000,
  });
  const reminderLine = (id: number): Message => ({
    ...message(id, "⏰ **loop** · lembrete de Ana\n\nbody"),
    author: "ai",
    tag: "reminder",
    ts: t0 + id * 60_000,
  });
  // 1 answered, 3 closed (went to the terminal), 5 still open, 7 answered but started a thread.
  const list = [
    ask(1),
    answer(2, 1),
    reminderLine(3),
    ask(4, true),
    ask(5),
    ask(7),
    answer(8, 7),
    reminderLine(9),
  ];
  const r: Room = {
    ...room(list),
    epics: [
      {
        id: "t7",
        title: "x",
        from_msg: 7,
        tasks: [],
      } as unknown as Room["epics"][number],
    ],
  };
  const line = askLines(r);
  expect(list.map((m) => line(m))).toEqual([
    "group",
    null,
    null,
    "group",
    null,
    "alone",
    null,
    null,
  ]);
  // The chat leaves your answers out (askAnswer) before it folds.
  const shown = list.filter((m) => m.id !== 2 && m.id !== 8);
  const rows = foldMessages(shown, {
    approved: () => false,
    held: (m) => m.id === 5,
    line,
  });
  expect(rows.map((m) => m.system?.map((x) => x.id) ?? m.id)).toEqual([
    [1, 3, 4],
    [7],
    [9],
  ]);
  expect(systemSummary(rows[0].system!).kinds).toEqual([
    { kind: "reminder", n: 1 },
    { kind: "ask", n: 2 },
  ]);
  // Another reply to an answered question (not its answer) keeps it out too.
  const extra = { ...answer(10, 1, "e mais isso"), author: "bia@test" };
  expect(askLines({ ...r, messages: [...list, extra] })(list[0])).toBe("alone");
  // One in another thread does not.
  const away = { ...extra, thread: "e1" };
  expect(askLines({ ...r, messages: [...list, away] })(list[0])).toBe("group");
});

test("a message that @mentions the reader stands out; their own lines and their agent's do not", () => {
  const reader = {
    me: "me@test",
    handles: { "me@test": "eu" },
    uids: { "me@test": "0123456789abcdef0123456789" },
  };
  const refsOf = (email: string) =>
    ({
      people: [{ email, start: 0, end: 3 }],
      agents: [],
      unresolved: [],
    }) as unknown as Message["refs"];
  const from = (text: string, more: Partial<Message> = {}): Message => ({
    ...message(1, text),
    author: "bia@test",
    ...more,
  });
  // A person link to my uid, whatever its label (every message since mentions are links).
  expect(
    mentionsReader(
      from(
        "oi [@Eu](https://chat.decocms.com/u/0123456789abcdef0123456789), olha",
      ),
      reader,
    ),
  ).toBe(true);
  // An older message: my @handle or my e-mail's local part.
  expect(mentionsReader(from("@eu olha isso"), reader)).toBe(true);
  expect(mentionsReader(from("@me olha isso"), reader)).toBe(true);
  // Refs decide when the server stored them.
  expect(
    mentionsReader(from("@eu", { refs: refsOf("other@test") }), reader),
  ).toBe(false);
  expect(
    mentionsReader(from("sem tag", { refs: refsOf("me@test") }), reader),
  ).toBe(true);
  // Someone else's mention, my own line, my agent's line, a deleted line.
  expect(mentionsReader(from("@outra olha"), reader)).toBe(false);
  expect(mentionsReader(from("@eu", { author: "me@test" }), reader)).toBe(
    false,
  );
  expect(
    mentionsReader(from("@eu", { author: "me@test", kind: "agent" }), reader),
  ).toBe(false);
  expect(mentionsReader(from("@eu", { deleted: 5 }), reader)).toBe(false);
});

test("what the reader answered (a reaction, or a line after it in its thread) loses its purple and its orange", () => {
  const me = "me@test";
  const from = (
    id: number,
    thread: string,
    more: Partial<ChatMessage> = {},
  ): ChatMessage => ({
    ...message(id, "@eu olha", thread),
    author: "bia@test",
    ...more,
  });
  const mine = (id: number, thread: string, more: Partial<ChatMessage> = {}) =>
    ({ ...message(id, "ok", thread), ...more }) as ChatMessage;
  const ids = (rows: ChatMessage[]) => [...answeredByReader(rows, me)].sort();
  // Your line answers what came before it in its own thread only; main is a thread like the others.
  expect(
    ids([from(1, "main"), from(2, "t1"), mine(3, "t1"), from(4, "t1")]),
  ).toEqual([2]);
  expect(ids([from(1, "main"), mine(2, "main"), from(3, "main")])).toEqual([1]);
  // Your reaction answers it; your agent's (#agent) and someone else's do not.
  expect(ids([from(1, "main", { reactions: { "👍": [me] } })])).toEqual([1]);
  expect(
    ids([
      from(1, "main", { reactions: { "👍": [`${me}#agent`, "bia@test"] } }),
    ]),
  ).toEqual([]);
  // Your agent's line is not you answering.
  expect(ids([from(1, "main"), mine(2, "main", { kind: "agent" })])).toEqual(
    [],
  );
  // Your line still sending answers it at once; one that failed does not.
  const unsent = (status: "sending" | "failed") =>
    mine(-1, "main", {
      outgoing: { clientId: "c", status, baseline: 1 },
    } as Partial<ChatMessage>);
  expect(ids([from(1, "main"), unsent("sending")])).toEqual([1]);
  expect(ids([from(1, "main"), unsent("failed")])).toEqual([]);
  // No reader, nothing answered.
  expect([
    ...answeredByReader([from(1, "main", { reactions: { "👍": [""] } })], ""),
  ]).toEqual([]);
});
