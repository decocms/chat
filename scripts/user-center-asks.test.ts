// "Seu agent precisa de você" in the user center (web/features/user-center/asks.ts, count.ts; Gimenes #6617).
import { expect, test } from "bun:test";
import {
  agentAsks,
  askLine,
  askApprove,
  askOptions,
  approveAllAsk,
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

test("Aprovar tudo turns it on for the account, then approves this question; a question with no Aprovar does nothing", async () => {
  const calls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${new URL(String(input), "http://x").pathname}`);
    return new Response(JSON.stringify({ error: "nope" }), { status: 404 });
  }) as typeof fetch;
  const permission = wait("a7", 1, {
    book_id: "room 1",
    about: JSON.stringify({ options: ["Aprovar", "Negar"], multi: false }),
  });
  // The server refused: the question is not answered.
  expect(await approveAllAsk(permission, fetcher)).toBe(false);
  expect(calls).toEqual(["POST /api/me/auto-approve"]);
  const question = wait("a8", 1, {
    about: JSON.stringify({ options: ["BLACK15", "LOJA15"], multi: false }),
  });
  expect(await approveAllAsk(question, fetcher)).toBe(false);
  expect(calls.length).toBe(1);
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
