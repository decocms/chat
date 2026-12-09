// "Seu agent precisa de você" in the user center (web/features/user-center/asks.ts, count.ts; Gimenes #6617).
import { expect, test } from "bun:test";
import {
  agentAsks,
  askLine,
  askApprove,
  askOptions,
  askDeny,
  askRequest,
  approveAsks,
  bulkAsks,
  answerAsk,
} from "../web/features/user-center/asks";
import { sendRoomCommandOnceHttp } from "../web/app/roomReact";
import { choicesOf } from "../web/features/chat-interactive/eligibility";
import { userCenterCount } from "../web/features/user-center/count";

const wait = (
  ref: string,
  ts: number,
  extra: Record<string, unknown> = {},
) => ({
  book_id: "r1",
  room: "Loja",
  ref,
  thread: "main",
  topic: "",
  author: "a@x.test",
  author_name: "Ana",
  text: "⏸ Seu Claude pede permissão: **Bash** · `ls`",
  ts,
  ...extra,
});

test("only your agents' questions, from every room, the oldest first", () => {
  const asks = agentAsks([
    wait("m3", 1),
    wait("a9", 30, { book_id: "r2" }),
    wait("a5", 20),
    wait("t1", 5),
    wait("b2", 2),
  ]);
  expect(asks.map((w) => w.ref)).toEqual(["a5", "a9"]);
});

test("the line drops the opener and the markdown; the options come from the choices JSON", () => {
  const w = wait("a1", 1, {
    about: JSON.stringify({ options: ["Aprovar", "Negar"], multi: false }),
  });
  expect(askLine(w)).toBe("pede permissão: Bash · ls");
  expect(askOptions(w)).toEqual(["Aprovar", "Negar"]);
  expect(askOptions(wait("a2", 1))).toEqual([]);
});

test("only a permission gets Aprovar; the account line goes from the question", () => {
  const permission = wait("a1", 1, {
    text: "⏸ Seu Claude pede permissão: **Bash**\n`ls`\n\nSó vale a resposta da sua conta logada aqui.",
    about: JSON.stringify({ options: ["Aprovar", "Negar"], multi: false }),
  });
  expect(askApprove(permission)).toBe("Aprovar");
  expect(askLine(permission)).toBe("pede permissão: Bash ls");
  const question = wait("a2", 1, {
    about: JSON.stringify({ options: ["BLACK15", "LOJA15"], multi: false }),
  });
  expect(askApprove(question)).toBeUndefined();
});

test("the phone's count has one row for the waiting agents, however many", () => {
  const pwa = {
    standalone: true,
    ios: false,
    android: false,
    notifications: "unsupported",
  } as never;
  const base = {
    update: false,
    pwa,
    me: { invites: [], requests: [], waits: [] as never[] },
  };
  const before = userCenterCount(base);
  expect(
    userCenterCount({
      ...base,
      me: { ...base.me, waits: [wait("a1", 1), wait("a2", 2)] as never },
    }),
  ).toBe(before + 1);
});

const CHOICES = JSON.stringify({ options: ["Aprovar", "Negar"], multi: false });
// The wait's text as src/book.ts askWait stores it: the question's first two lines on one line.
const stored = (text: string) => text.split("\n").slice(0, 2).join(" ").slice(0, 600);

test("a permission reads as its tool, what it does and its whole input; Negar is the hook's deny", () => {
  const command =
    "bun run db:migrate --env staging && bun scripts/report.ts --out reports/weekly-summary.md --format markdown --include-charts --since 2026-12-01";
  const w = wait("a1", 1, {
    about: CHOICES,
    text: stored(
      `⏸ Seu Claude pede permissão: **Bash** · Roda as migrações no banco de teste e gera o relatório da semana com os gráficos de vendas por canal e por região\n\`${command}\`\n\nSó vale a resposta da sua conta logada aqui.`,
    ),
  });
  expect(askRequest(w)).toEqual({
    kind: "permission",
    tool: "Bash",
    server: "",
    about:
      "Roda as migrações no banco de teste e gera o relatório da semana com os gráficos de vendas por canal e por região",
    input: { kind: "code", text: command },
    line: command,
    cut: false,
  });
  expect(askDeny(w)).toBe("Negar");
  expect(askDeny(wait("a2", 1, { about: JSON.stringify({ options: ["BLACK15"], multi: false }) }))).toBeUndefined();
});

test("an MCP tool shows its server apart, the verb joins the description, and fields stay fields", () => {
  const w = wait("a1", 1, {
    about: CHOICES,
    text: stored(
      "⏸ Seu Claude pede permissão: **mcp__example__create_issue** · **create** · Abre a issue\n`title: Revisar o checkout · labels: bug, checkout`",
    ),
  });
  expect(askRequest(w)).toMatchObject({
    kind: "permission",
    tool: "create_issue",
    server: "example",
    about: "create · Abre a issue",
    input: {
      kind: "fields",
      fields: [
        { key: "title", value: "Revisar o checkout" },
        { key: "labels", value: "bug, checkout" },
      ],
    },
    cut: false,
  });
  // No input: nothing to open.
  expect(askRequest(wait("a2", 1, { text: "⏸ Seu Claude pede permissão: **ExitWorktree** `{}`" }))).toMatchObject({
    tool: "ExitWorktree",
    about: "",
    input: { kind: "none" },
  });
});

test("an input cut by the stored text (older rows: 300 characters) says so; a plan and a question are not permissions", () => {
  const long = "x".repeat(400);
  const old = wait("a1", 1, {
    text: `⏸ Seu Claude pede permissão: **Bash** · Faz algo \`${long}\``.slice(0, 300),
  });
  const read = askRequest(old);
  expect(read).toMatchObject({ kind: "permission", tool: "Bash", about: "Faz algo", cut: true });
  expect(read.kind === "permission" && read.line.startsWith("xxx")).toBe(true);
  expect(askRequest(wait("a2", 1, { text: "⏸ Seu Claude quer seguir com este plano: " }))).toEqual({ kind: "plan" });
  expect(askRequest(wait("a3", 1, { text: "❓ Seu Claude pergunta · **Código** Qual vai ser o código do cupom?" }))).toEqual({
    kind: "question",
    text: "Código Qual vai ser o código do cupom?",
  });
});

test("Aprovar os N pedidos takes only permissions, and answers each with its Aprovar over the content API", async () => {
  const permission = (ref: string, ts: number, book = "room01") =>
    wait(ref, ts, { book_id: book, about: CHOICES, text: "⏸ Seu Claude pede permissão: **Read** `docs/a.md`" });
  const plan = wait("a5", 5, { about: CHOICES, text: "⏸ Seu Claude quer seguir com este plano: " });
  const question = wait("a6", 6, { about: JSON.stringify({ options: ["BLACK15", "LOJA15"], multi: false }) });
  const list = bulkAsks([permission("a3", 3), plan, question, permission("a4", 4, "room02")]);
  expect(list.map((w) => w.ref)).toEqual(["a3", "a4"]);
  const sent: { room: string; text?: string; reply_to?: number }[] = [];
  const fetcher = async (_url: string, init?: RequestInit) => {
    const [call] = JSON.parse(String(init?.body)) as {
      id: number;
      params: { room: string; command: { text?: string; reply_to?: number } };
    }[];
    sent.push({ room: call!.params.room, ...call!.params.command });
    // The second room refuses: its ref comes back.
    if (call!.params.room === "room02")
      return new Response(JSON.stringify([{ jsonrpc: "2.0", id: call!.id, error: { code: -32000, message: "no" } }]));
    return new Response(JSON.stringify([{ jsonrpc: "2.0", id: call!.id, result: { events: [] } }]));
  };
  expect(await approveAsks(list, fetcher)).toEqual(["a4"]);
  expect(sent).toMatchObject([
    { room: "room01", text: "Aprovar", reply_to: 3 },
    { room: "room02", text: "Aprovar", reply_to: 4 },
  ]);
});

test("a question that Aprovar tudo approved on the server reads as auto; one closed in the terminal does not", () => {
  const base = { options: ["Aprovar", "Negar"], multi: false };
  expect(choicesOf(JSON.stringify({ ...base, closed: "auto" }))).toMatchObject({ closed: true, auto: true });
  expect(choicesOf(JSON.stringify({ ...base, closed: "terminal" }))?.auto).toBeUndefined();
});

test("answering from the user center goes over the content API (room.command), not a room socket", async () => {
  const bodies: { method: string; params: { room: string; command: { t: string; text?: string; reply_to?: number } } }[] = [];
  const fetcher = async (url: string, init?: RequestInit) => {
    expect(url).toBe("/api/rpc");
    const [call] = JSON.parse(String(init?.body)) as (typeof bodies[number] & { id: number })[];
    bodies.push(call!);
    return new Response(JSON.stringify([{ jsonrpc: "2.0", id: call!.id, result: { events: [] } }]));
  };
  const question = wait("a7", 1, { book_id: "room01", about: JSON.stringify({ options: ["Aprovar", "Negar"], multi: false }) });
  expect(await answerAsk(question, "Aprovar", fetcher)).toBe(true);
  expect(bodies[0]).toMatchObject({ method: "room.command", params: { room: "room01", command: { t: "msg", text: "Aprovar", reply_to: 7 } } });
});

test("one command to a room not open: refused is false; only a 404 (the data flow off) falls back to the room socket", async () => {
  const sockets: string[] = [];
  const once = async (url: string) => (sockets.push(url), true);
  const answering = (response: () => Response) => async () => response();
  const refused = answering(() => new Response(JSON.stringify([{ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "unknown thread" } }])));
  expect(await sendRoomCommandOnceHttp("room01", "main", { t: "react", id: 1, emoji: "👍" }, { fetcher: refused, once })).toBe(false);
  const busy = answering(() => new Response("", { status: 429 }));
  expect(await sendRoomCommandOnceHttp("room01", "main", { t: "react", id: 1, emoji: "👍" }, { fetcher: busy, once })).toBe(false);
  expect(sockets).toEqual([]);
  const off = answering(() => new Response("", { status: 404 }));
  expect(await sendRoomCommandOnceHttp("room01", "e7", { t: "react", id: 1, emoji: "👍" }, { fetcher: off, once, href: "https://chat.test/" })).toBe(true);
  expect(sockets).toEqual(["wss://chat.test/ws/room01?t=e7&peek=1&lite=1"]);
});
