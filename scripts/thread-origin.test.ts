// Every new thread starts from a message in the main thread (Gimenes #4123, #4126): the actual Book over an
// in-memory SQLite (bun:sqlite) standing in for the Durable Object's storage. D1, alarms and AI are fakes.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { encodeCall } from "../shared/jsonRpc";
import type { RoomCommand } from "../shared/commands";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
const email = "member@example.test";

function cursor(rows: Record<string, unknown>[], written: number) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function fixture() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
  const statement = () => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [ws],
    getTags: () => [email],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: { prepare: statement, batch: async () => [] },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "abcdef");
  book.wakeAt = async () => {};
  book.members = async () => [email];
  let rpc = 0;
  const run = async (command: RoomCommand) => {
    const id = `r-${++rpc}`;
    await book.webSocketMessage(
      ws as unknown as WebSocket,
      encodeCall(command, id),
    );
    const reply = frames
      .map(
        (frame) =>
          JSON.parse(frame) as { id?: string; error?: { message: string } },
      )
      .find((frame) => frame.id === id);
    if (!reply) throw Error("no reply");
    return reply.error
      ? { ok: false as const, error: reply.error.message }
      : { ok: true as const };
  };
  const messages = () =>
    db
      .query(
        `SELECT id, thread, author, kind, via, text, reply_to FROM messages ORDER BY id`,
      )
      .all() as {
      id: number;
      thread: string;
      author: string;
      kind: string | null;
      via: string | null;
      text: string;
      reply_to: number | null;
    }[];
  const epic = (id: string) =>
    db
      .query(`SELECT id, title, owner, from_msg FROM epics WHERE id = ?`)
      .get(id) as {
      id: string;
      title: string;
      owner: string | null;
      from_msg: number | null;
    } | null;
  const acks = () =>
    db.query(`SELECT msg_id, agent, status FROM acks`).all() as {
      msg_id: number;
      agent: string;
      status: string;
    }[];
  const ageAcks = (ms: number) =>
    db.query(`UPDATE acks SET ts = ts - ?`).run(ms);
  return { book, run, messages, epic, acks, ageAcks };
}

test("the sidebar's Nova thread writes the title in main and the thread starts from it; the same id again makes nothing", async () => {
  const f = fixture();
  expect(
    await f.run({ t: "epic", title: "Novo onboarding", id: "aaaa0001" }),
  ).toEqual({ ok: true });
  const [line] = f.messages();
  expect(line).toMatchObject({
    thread: "main",
    author: email,
    kind: null,
    text: "Novo onboarding",
  });
  expect(f.epic("aaaa0001")).toMatchObject({
    title: "Novo onboarding",
    owner: email,
    from_msg: line.id,
  });
  expect(
    await f.run({ t: "epic", title: "Novo onboarding", id: "aaaa0001" }),
  ).toEqual({ ok: true });
  expect(f.messages()).toHaveLength(1);
});

test("a thread from a message in main starts from that message, with no new line", async () => {
  const f = fixture();
  await f.run({ t: "msg", thread: "main", text: "vamos mudar o onboarding?" });
  const [source] = f.messages();
  expect(
    await f.run({
      t: "epic",
      title: "Onboarding",
      from: source.id,
      id: "aaaa0002",
    }),
  ).toEqual({ ok: true });
  expect(f.messages()).toHaveLength(1);
  expect(f.epic("aaaa0002")?.from_msg).toBe(source.id);
  expect(f.book.epics().find((e) => e.id === "aaaa0002")?.parent).toBeNull();
});

test("a thread from a message inside a thread starts from that message: it nests, and nothing goes to main (Gui #6781)", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0003" });
  await f.run({ t: "msg", thread: "aaaa0003", text: "e o reembolso?" });
  const source = f.messages().find((m) => m.thread === "aaaa0003")!;
  const before = f.messages().length;
  expect(
    await f.run({
      t: "epic",
      title: "Reembolso",
      from: source.id,
      id: "aaaa0004",
    }),
  ).toEqual({ ok: true });
  expect(f.messages()).toHaveLength(before);
  expect(f.epic("aaaa0004")?.from_msg).toBe(source.id);
  expect(f.book.epics().find((e) => e.id === "aaaa0004")?.parent).toBe(
    "aaaa0003",
  );
  expect(f.book.epicsFrom(source.id).map((e) => e.id)).toEqual(["aaaa0004"]);
});

test("a thread from an unknown message is refused", async () => {
  const f = fixture();
  expect(await f.run({ t: "epic", title: "X", from: 999 })).toEqual({
    ok: false,
    error: "unknown message",
  });
  expect(f.messages()).toHaveLength(0);
});

test("an agent's start_thread inside a thread continues that thread by default (Gui #7028)", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({ t: "msg", thread: "aaaa0005", text: "sim, faz" });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  const epics = f.book.epics().length;
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Pagamentos v2",
    "",
    ["Integrar Pix"],
    "Claude Opus 5.5",
    source.id,
  )) as { ok: boolean; epic_id: string; placement: string };
  expect(out).toMatchObject({
    ok: true,
    epic_id: "aaaa0005",
    placement: "same",
  });
  expect(f.book.epics()).toHaveLength(epics);
  expect(
    f.book
      .epics()
      .find((e) => e.id === "aaaa0005")
      ?.tasks.map((t) => t.title),
  ).toContain("Integrar Pix");
});

test("placement child nests under the request (Gui #6781), at most 2 levels", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "cria um épico pro reembolso",
  });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  const before = f.messages().length;
  const child = (await f.book.agentEpic(
    "abcdef",
    email,
    "Reembolso",
    "",
    ["Fazer"],
    "Claude Opus 5.5",
    source.id,
    "",
    false,
    false,
    "child",
    true,
  )) as { ok: boolean; epic_id: string };
  expect(child.ok).toBe(true);
  expect(f.messages()).toHaveLength(before);
  expect(f.epic(child.epic_id)?.from_msg).toBe(source.id);
  expect(f.book.epics().find((e) => e.id === child.epic_id)?.parent).toBe(
    "aaaa0005",
  );
  // A child asked inside the child: a third level would open, so it becomes the child's sibling.
  await f.run({ t: "msg", thread: child.epic_id, text: "e o estorno parcial" });
  const deeper = f
    .messages()
    .filter((m) => m.thread === child.epic_id)
    .at(-1)!;
  const third = (await f.book.agentEpic(
    "abcdef",
    email,
    "Estorno parcial",
    "",
    ["Fazer"],
    "Claude Opus 5.5",
    deeper.id,
    "",
    false,
    false,
    "child",
    true,
  )) as { ok: boolean; epic_id: string };
  expect(f.book.epics().find((e) => e.id === third.epic_id)?.parent).toBe(
    "aaaa0005",
  );
  const line = f
    .messages()
    .find((m) => m.id === f.epic(third.epic_id)?.from_msg)!;
  expect(line).toMatchObject({
    thread: "aaaa0005",
    kind: "agent",
    reply_to: deeper.id,
  });
});

test("placement sibling opens a thread beside the asking one, from a line that replies to the request", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "outra coisa: o app tá lento",
  });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Performance",
    "O app abre rápido.",
    ["Medir"],
    "Claude Opus 5.5",
    source.id,
    "",
    false,
    false,
    "sibling",
    true,
  )) as { ok: boolean; epic_id: string };
  const line = f
    .messages()
    .find((m) => m.id === f.epic(out.epic_id)?.from_msg)!;
  expect(line).toMatchObject({
    thread: "main",
    kind: "agent",
    reply_to: source.id,
  });
  expect(f.book.epics().find((e) => e.id === out.epic_id)?.parent).toBeFalsy();
  // The request now has its thread: a retry returns it instead of a second one.
  const again = (await f.book.agentEpic(
    "abcdef",
    email,
    "Performance",
    "",
    [],
    "Claude Opus 5.5",
    source.id,
    "",
    false,
    false,
    "sibling",
    true,
  )) as { epic_id: string };
  expect(again.epic_id).toBe(out.epic_id);
});

test("an agent's start_thread with no request: its line in main is the thread's origin", async () => {
  const f = fixture();
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Limpeza",
    "",
    [],
    "Claude Opus 5.5",
  )) as { ok: boolean; epic_id: string };
  const line = f.messages().at(-1)!;
  expect(line).toMatchObject({ thread: "main", kind: "agent" });
  expect(line.text).toContain("Limpeza");
  expect(f.epic(out.epic_id)?.from_msg).toBe(line.id);
});

test("a thread made from someone else's message is theirs, a retry still works, and @vibe's goes to the maker (Gimenes #4594)", async () => {
  const f = fixture();
  const gui = "gui@example.test";
  const theirs = f.book.addMessage("main", gui, "e se a gente mudar o inbox?");
  expect(
    await f.run({ t: "epic", title: "Inbox", from: theirs.id, id: "aaaa0010" }),
  ).toEqual({ ok: true });
  expect(f.epic("aaaa0010")?.owner).toBe(gui);
  // The same click again (a lost answer) is not refused.
  expect(
    await f.run({ t: "epic", title: "Inbox", from: theirs.id, id: "aaaa0010" }),
  ).toEqual({ ok: true });
  const vibe = f.book.addMessage("main", "ai", "lembrete: revisar o PR");
  await f.run({ t: "epic", title: "Revisar", from: vibe.id, id: "aaaa0011" });
  expect(f.epic("aaaa0011")?.owner).toBe(email);
});

test("start_epic with no from_message_id never quotes an unrelated message: it starts from its own title and why", async () => {
  const f = fixture();
  const other = "other@example.test";
  // Recent, unrelated messages: the human's own in main and in a thread, and someone else's.
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0020" });
  f.book.addMessage("main", email, "alguém viu o deploy de ontem?");
  f.book.addMessage("aaaa0020", email, "e o reembolso?");
  f.book.addMessage("main", other, "almoço às 13h?");
  const before = f.messages().map((m) => m.id);
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Card de app mais bonito",
    "O card de app no chat fica mais legível.",
    ["Ajustar o card"],
    "Claude Opus 5.5",
    undefined,
    "agent-1",
  )) as { ok: boolean; epic_id: string };
  expect(out.ok).toBe(true);
  const line = f.messages().at(-1)!;
  expect(before).not.toContain(line.id);
  expect(line).toMatchObject({
    thread: "main",
    author: email,
    kind: "agent",
    reply_to: null,
    text: "**Card de app mais bonito**\n\nO card de app no chat fica mais legível.",
  });
  expect(f.epic(out.epic_id)?.from_msg).toBe(line.id);
  // Nothing unrelated is marked as taken by the agent.
  expect(f.acks()).toEqual([]);
});

test("start_epic with from_message_id starts from that message and takes it", async () => {
  const f = fixture();
  const source = f.book.addMessage(
    "main",
    email,
    "deixa o card de app mais bonito",
  );
  f.book.addMessage("main", email, "outra coisa depois");
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Card de app",
    "",
    ["Ajustar"],
    "Claude Opus 5.5",
    source.id,
    "agent-1",
  )) as { ok: boolean; epic_id: string };
  expect(out.ok).toBe(true);
  expect(f.epic(out.epic_id)?.from_msg).toBe(source.id);
  expect(f.acks()).toEqual([
    { msg_id: source.id, agent: "agent-1", status: "doing" },
  ]);
});

test("start_epic right after acking a request takes that request's thread; an old ack is not the request", async () => {
  const f = fixture();
  const request = f.book.addMessage(
    "main",
    email,
    "melhora o card de app no chat",
  );
  f.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", request.id);
  f.book.addMessage("main", email, "e o deploy?");
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Card de app",
    "",
    ["Ajustar"],
    "Claude Opus 5.5",
    undefined,
    "agent-1",
  )) as { ok: boolean; epic_id: string };
  expect(f.epic(out.epic_id)?.from_msg).toBe(request.id);
  expect(f.book.epicsFrom(request.id).map((e) => e.id)).toEqual([out.epic_id]);

  // Later, an ack older than a few minutes: the next thread with no from_message_id has its own line.
  const g = fixture();
  const old = g.book.addMessage("main", email, "melhora o card de app no chat");
  g.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", old.id);
  g.ageAcks(60 * 60_000);
  const later = (await g.book.agentEpic(
    "abcdef",
    email,
    "Limpeza",
    "",
    [],
    "Claude Opus 5.5",
    undefined,
    "agent-1",
  )) as { ok: boolean; epic_id: string };
  const line = g.messages().at(-1)!;
  expect(line).toMatchObject({
    thread: "main",
    kind: "agent",
    reply_to: null,
    text: "**Limpeza**",
  });
  expect(g.epic(later.epic_id)?.from_msg).toBe(line.id);
});

test("one thread per message (Gimenes #5068): a second create is refused, and start_epic returns the thread it has", async () => {
  const f = fixture();
  const gui = "gui@example.test";
  const ask = f.book.addMessage("main", gui, "dá pra limpar as threads?");
  expect(
    await f.run({ t: "epic", title: "Limpar", from: ask.id, id: "aaaa0030" }),
  ).toEqual({ ok: true });
  // Someone else clicks "Criar thread" on the same message with a new id.
  expect(
    await f.run({ t: "epic", title: "Limpar 2", from: ask.id, id: "aaaa0031" }),
  ).toEqual({ ok: false, error: "this message already has a thread" });
  // An agent asked to start a thread from it gets the same one back, with its new task.
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Outra thread",
    "",
    ["Apagar as duplicadas"],
    "Claude Opus 5.5",
    ask.id,
  )) as { ok: boolean; epic_id: string; note?: string };
  expect(out.ok).toBe(true);
  expect(out.epic_id).toBe("aaaa0030");
  expect(out.note).toContain("aaaa0030");
  expect(
    f.book
      .epics()
      .find((e) => e.id === "aaaa0030")
      ?.tasks.map((t) => t.title),
  ).toContain("Apagar as duplicadas");
  expect(f.book.epics().filter((e) => e.from_msg === ask.id)).toHaveLength(1);
});

test("an ack's thread gets the model's title after the ack; the cut text stays when the model fails", async () => {
  const { cleanThreadTitle, cutTitle, threadTitlePrompt } = await import("../src/threadTitle");
  const long = "acabei de abrir essa thread aqui, mas olha como o nome ficou cortado no meio da frase e sem sentido nenhum";
  expect(cutTitle(long)).toBe("acabei de abrir essa thread aqui, mas olha como o nome ficou cortado…");
  expect(cleanThreadTitle('"Threads: nome a partir do pedido."')).toBe("Threads: nome a partir do pedido");
  expect(cleanThreadTitle('"Threads: nome a partir do pedido".')).toBe("Threads: nome a partir do pedido");
  expect(cleanThreadTitle("Push: um dois três quatro cinco seis sete oito")).toBeNull();
  expect(cutTitle("a".repeat(69) + "😀 fim")).not.toMatch(/[\uD800-\uDBFF]…$/);
  expect(cleanThreadTitle("")).toBeNull();
  expect(cleanThreadTitle("x".repeat(90))).toBeNull();
  expect(threadTitlePrompt("e isso?", "o push não chega")).toContain("<reply_quote>\no push não chega");

  const f = fixture();
  const asked: { text: string; quote?: string }[] = [];
  let answer: (t: string | null) => void = () => {};
  f.book.suggestThreadTitle = (text: string, quote?: string) => {
    asked.push({ text, quote });
    return new Promise((r) => (answer = r));
  };
  const before = f.book.addMessage("main", "other@example.test", "as notificações não chegam no desktop nem no celular");
  const request = f.book.addMessage("main", email, long, { replyTo: before.id });
  const out = f.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", request.id) as { thread?: string };
  const id = out.thread!;
  // The ack returns at once, with the cut text as the title.
  expect(f.epic(id)?.title).toBe(cutTitle(long));
  expect(asked).toEqual([{ text: long, quote: "as notificações não chegam no desktop nem no celular" }]);
  answer("Threads: nome automático do pedido");
  await new Promise((r) => setTimeout(r, 0));
  expect(f.epic(id)?.title).toBe("Threads: nome automático do pedido");
  expect(f.book.get(`doc:${id}`)?.startsWith("# Threads: nome automático do pedido\n")).toBe(true);
  // A later start_thread with a title still wins.
  await f.book.agentEpic("abcdef", email, "Threads: nome a partir do pedido", "", [], "Claude Opus 5.5", request.id, "agent-1");
  expect(f.epic(id)?.title).toBe("Threads: nome a partir do pedido");

  // The model fails: the cut text stays.
  const g = fixture();
  g.book.suggestThreadTitle = async () => null;
  const r2 = g.book.addMessage("main", email, "o deploy quebrou de novo");
  const t2 = (g.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", r2.id) as { thread?: string }).thread!;
  await new Promise((r) => setTimeout(r, 0));
  expect(g.epic(t2)?.title).toBe("o deploy quebrou de novo");
});

test("start_thread before the model answers keeps the agent's title", async () => {
  const f = fixture();
  let answer: (t: string | null) => void = () => {};
  f.book.suggestThreadTitle = () => new Promise((r) => (answer = r));
  const request = f.book.addMessage("main", email, "olha o push, não chega nada no celular");
  const id = (f.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", request.id) as { thread?: string }).thread!;
  await f.book.agentEpic("abcdef", email, "Push: notificações não chegam", "", [], "Claude Opus 5.5", request.id, "agent-1");
  answer("Push: nada chega no celular");
  await new Promise((r) => setTimeout(r, 0));
  expect(f.epic(id)?.title).toBe("Push: notificações não chegam");
});

test('"Abrir thread" on a message: the model names the thread while it has the app\'s cut text; a typed title stays', async () => {
  const { messageThreadTitle } = await import("../shared/messageThreadTitle");
  const long =
    "olha só, as notificações de push não estão chegando nem no desktop nem no celular desde ontem";
  const f = fixture();
  const asked: string[] = [];
  let answer: (t: string | null) => void = () => {};
  f.book.suggestThreadTitle = (text: string) => {
    asked.push(text);
    return new Promise((r) => (answer = r));
  };
  const source = f.book.addMessage("main", email, long);
  const cut = messageThreadTitle(long);
  expect(
    await f.run({ t: "epic", title: cut, from: source.id, id: "aaaa0101" }),
  ).toEqual({ ok: true });
  expect(f.epic("aaaa0101")?.title).toBe(cut);
  expect(asked).toEqual([long]);
  answer("Push: notificações não chegam");
  await new Promise((r) => setTimeout(r, 0));
  expect(f.epic("aaaa0101")?.title).toBe("Push: notificações não chegam");
  expect(
    f.book.get("doc:aaaa0101")?.startsWith("# Push: notificações não chegam\n"),
  ).toBe(true);

  // A title that is not the app's cut text (typed by someone) is never sent to the model.
  const other = f.book.addMessage("main", email, "e o onboarding novo?");
  expect(
    await f.run({
      t: "epic",
      title: "Onboarding",
      from: other.id,
      id: "aaaa0102",
    }),
  ).toEqual({ ok: true });
  expect(asked).toHaveLength(1);

  // Renamed before the model answers: the person's title stays.
  const third = f.book.addMessage(
    "main",
    email,
    "o deploy quebrou de novo no staging",
  );
  await f.run({
    t: "epic",
    title: messageThreadTitle("o deploy quebrou de novo no staging"),
    from: third.id,
    id: "aaaa0103",
  });
  await f.run({
    t: "epic.rename",
    id: "aaaa0103",
    title: "Deploy: staging quebrado",
  });
  answer("Deploy: staging quebrou de novo");
  await new Promise((r) => setTimeout(r, 0));
  expect(f.epic("aaaa0103")?.title).toBe("Deploy: staging quebrado");
});

test("the router's answer thread gets the model's title; the cut text stays when the model fails", async () => {
  const { cutTitle } = await import("../src/threadTitle");
  const long =
    "por que o custo de aquisição de clientes subiu tanto no último trimestre comparado com o anterior?";
  const f = fixture();
  let answer: (t: string | null) => void = () => {};
  f.book.suggestThreadTitle = () => new Promise((r) => (answer = r));
  f.book.agentOpenDoc = async () => ({ ok: true, opened_in_tabs: 0, note: "" });
  const q = f.book.addMessage("main", email, long);
  await f.book.makeAnswerThread(q.id, email, long);
  const [routed] = f.book.epicsFrom(q.id);
  expect(f.epic(routed.id)?.title).toBe(cutTitle(long));
  answer("CAC: alta no último trimestre");
  await new Promise((r) => setTimeout(r, 0));
  expect(f.epic(routed.id)?.title).toBe("CAC: alta no último trimestre");
  expect(f.book.get(`doc:${routed.id}`)).toBe(
    "# CAC: alta no último trimestre\n",
  );

  const g = fixture();
  g.book.suggestThreadTitle = async () => null;
  g.book.agentOpenDoc = async () => ({ ok: true, opened_in_tabs: 0, note: "" });
  const q2 = g.book.addMessage("main", email, "quanto custa o plano anual?");
  await g.book.makeAnswerThread(q2.id, email, "quanto custa o plano anual?");
  await new Promise((r) => setTimeout(r, 0));
  expect(g.epic(g.book.epicsFrom(q2.id)[0].id)?.title).toBe(
    "quanto custa o plano anual?",
  );
});

// Main opens a thread per request; inside a thread the agent stays in it (Gimenes, 2026-12-15: agents kept opening a
// new thread for each message he wrote inside a thread). Only explicit: true (his explicit ask) opens another one.
test("ack on a message inside a thread returns in_thread and tells the agent to stay there, never a new thread", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "agora arruma o Pix também",
  });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  const epics = f.book.epics().length;
  const out = f.book.agentAck(
    "abcdef",
    "agent-1",
    email,
    "Claude Opus 5.5",
    source.id,
  ) as {
    thread?: string;
    in_thread?: string;
    how?: string;
  };
  expect(out.thread).toBeUndefined();
  expect(out.in_thread).toBe("aaaa0005");
  expect(out.how).toContain("same thread");
  expect(out.how).toContain("Do not start a new thread");
  expect(out.how).toContain("explicit: true");
  expect(f.book.epics()).toHaveLength(epics);
  // In main the ack still opens the request's thread (rule 1).
  await f.run({ t: "msg", thread: "main", text: "faz um relatório de vendas" });
  const inMain = f
    .messages()
    .filter((m) => m.thread === "main")
    .at(-1)!;
  const main = f.book.agentAck(
    "abcdef",
    "agent-1",
    email,
    "Claude Opus 5.5",
    inMain.id,
  ) as {
    thread?: string;
    in_thread?: string;
  };
  expect(main.thread).toBeTruthy();
  expect(main.in_thread).toBeUndefined();
});

test("start_thread inside a thread without explicit stays in that thread: sibling, child and answer too", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "outra coisa: o app tá lento",
  });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "quantos pagamentos falharam ontem?",
  });
  const [other, question] = f.messages().filter((m) => m.thread === "aaaa0005");
  const epics = f.book.epics().length;
  const messages = f.messages().length;
  for (const [from, placement, answer] of [
    [other.id, "sibling", false],
    [other.id, "child", false],
    [question.id, undefined, true],
  ] as const) {
    const out = (await f.book.agentEpic(
      "abcdef",
      email,
      "Performance",
      "O app abre rápido.",
      ["Medir"],
      "Claude Opus 5.5",
      from,
      "agent-1",
      false,
      answer,
      placement,
    )) as {
      epic_id: string;
      placement: string;
      stayed_in_thread?: boolean;
      note: string;
    };
    expect(out).toMatchObject({
      epic_id: "aaaa0005",
      placement: "same",
      stayed_in_thread: true,
    });
    expect(out.note).toContain("explicit: true");
  }
  expect(f.book.epics()).toHaveLength(epics);
  expect(f.messages()).toHaveLength(messages);
});

test("ack inside a thread, then start_thread with no from_message_id: the same thread", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({ t: "msg", thread: "aaaa0005", text: "e o boleto?" });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  f.book.agentAck("abcdef", "agent-1", email, "Claude Opus 5.5", source.id);
  const epics = f.book.epics().length;
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Boleto",
    "Boleto funciona.",
    ["Testar boleto"],
    "Claude Opus 5.5",
    undefined,
    "agent-1",
    false,
    false,
    "sibling",
  )) as { epic_id: string };
  expect(out.epic_id).toBe("aaaa0005");
  expect(f.book.epics()).toHaveLength(epics);
});

test("explicit: true (the human asked for another thread) opens a sibling by default", async () => {
  const f = fixture();
  await f.run({ t: "epic", title: "Pagamentos", id: "aaaa0005" });
  await f.run({
    t: "msg",
    thread: "aaaa0005",
    text: "abre outra thread pro app lento",
  });
  const source = f.messages().find((m) => m.thread === "aaaa0005")!;
  const out = (await f.book.agentEpic(
    "abcdef",
    email,
    "Performance",
    "O app abre rápido.",
    ["Medir"],
    "Claude Opus 5.5",
    source.id,
    "agent-1",
    false,
    false,
    undefined,
    true,
  )) as { epic_id: string; stayed_in_thread?: boolean };
  expect(out.epic_id).not.toBe("aaaa0005");
  expect(out.stayed_in_thread).toBeUndefined();
  expect(f.book.epics().find((e) => e.id === out.epic_id)?.parent).toBeFalsy();
  const line = f
    .messages()
    .find((m) => m.id === f.epic(out.epic_id)?.from_msg)!;
  expect(line).toMatchObject({
    thread: "main",
    kind: "agent",
    reply_to: source.id,
  });
});

test("the rules, how_to_answer and the tool schema say: main opens a thread, inside a thread stay in it", async () => {
  const { AGENT_RULES } = await import("../shared/agentRules");
  const { TOOLS } = await import("../src/agent");
  expect(AGENT_RULES.acks).toContain("Inside a thread");
  expect(AGENT_RULES.acks).toContain("`in_thread`");
  expect(AGENT_RULES.acks).toContain("`explicit: true`");
  expect(AGENT_RULES["request-loop"]).toContain("do not start a new thread");
  expect(AGENT_RULES["answer-in-doc"]).toContain(
    "Do not start an answer thread there",
  );
  // The old nudge toward a sibling for "a different subject" is gone.
  expect(Object.values(AGENT_RULES).join("\n")).not.toContain(
    "Only a different subject is",
  );
  const start = TOOLS.find((t) => t.name === "start_thread")!;
  const props = start.inputSchema.properties as Record<
    string,
    { description?: string }
  >;
  expect(props.explicit?.description).toContain("explicitly asked");
  expect(start.description).toContain("explicit: true");
  expect(TOOLS.find((t) => t.name === "ack")!.description).toContain(
    "in_thread",
  );
});
