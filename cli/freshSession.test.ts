// A new conversation after each answer (cli/freshSession.ts): when the runner clears a room's Claude, and when not.
//   bun test cli/freshSession.test.ts
import { describe, expect, test } from "bun:test";
import { FRESH_QUIET_MS, freshDecision, freshRooms, sessionWork, WORK_MAX_AGE_MS, type SessionWork } from "./freshSession";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const at = (agoMs = 60_000) => new Date(NOW - agoMs).toISOString();
let n = 0;
/** One assistant line of a transcript with one tool call. */
const call = (name: string, input: Record<string, unknown>, ago?: number, id = `toolu_${++n}`) =>
  JSON.stringify({
    type: "assistant",
    timestamp: at(ago),
    message: { content: [{ type: "tool_use", id, name, input }] },
  });
const bash = (command: string, extra: Record<string, unknown> = {}, ago?: number, id?: string) =>
  call("Bash", { command, ...extra }, ago, id);
const done = (id: string) =>
  JSON.stringify({
    type: "queue-operation",
    content: `<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>completed</status>`,
  });
const work = (lines: string[]) => sessionWork(lines, NOW);

describe("freshRooms", () => {
  test("on by default; off turns it off; a list limits it", () => {
    for (const raw of [undefined, "", " ", "on", "ALL"]) expect(freshRooms(raw)("b1e9be13fb69")).toBe(true);
    for (const raw of ["off", "0", "false", "none", "Off"]) expect(freshRooms(raw)("b1e9be13fb69")).toBe(false);
    const only = freshRooms("b1e9be13fb69, 593e85c1c57c si708af261240999b14e25");
    expect(["b1e9be13fb69", "593e85c1c57c", "si708af261240999b14e25"].every(only)).toBe(true);
    expect(only("0153cd19e377")).toBe(false);
    expect(freshRooms("a;rm -rf /")("a;rm")).toBe(false);
  });
});

describe("sessionWork", () => {
  test("a CLI ack doing closed by the reply", () => {
    const w = work([
      bash(`deco-chat call ack '{"room_id":"r","message_id":5,"status":"doing"}'`),
      bash(`deco-chat call post '{"room_id":"r","reply_to":5,"text":"feito"}'`),
    ]);
    expect(w).toEqual({ posted: true, doing: [], background: [], typed: false });
  });

  test("an ack doing with no reply stays open; escaped quotes and shell variables parse", () => {
    const w = work([
      bash(`R=abc && deco-chat call ack "{\\"room_id\\":\\"$R\\",\\"message_id\\":2,\\"status\\":\\"doing\\"}" | head -c 300`),
      bash(`deco-chat call post '{"room_id":"r","reply_to":9,"text":"outra"}'`),
    ]);
    expect(w.doing).toEqual(["2"]);
    expect(w.posted).toBe(true);
  });

  test("ack done or idle closes it; a post with done: true closes only its own ack, not the others", () => {
    expect(work([bash(`deco-chat call ack '{"message_id":7}'`), bash(`deco-chat call ack '{"message_id":7,"status":"idle"}'`)]).doing).toEqual([]);
    // A still waits on a question in its thread; B is delivered with done: true. Before, A was closed too (#1714 review).
    expect(
      work([
        bash(`deco-chat call ack '{"message_id":7}'`),
        bash(`deco-chat call ack '{"message_id":8}'`),
        bash(`deco-chat call post '{"text":"entregue","done":true}'`),
      ]).doing,
    ).toEqual(["7"]);
    expect(
      work([
        bash(`deco-chat call ack '{"message_id":7}'`),
        bash(`deco-chat call ack '{"message_id":8}'`),
        bash(`deco-chat call post '{"reply_to":7,"text":"entregue","done":true}'`),
      ]).doing,
    ).toEqual(["8"]);
  });

  test("a person who typed in the terminal keeps the session; the runner's own words do not", () => {
    const user = (content: unknown) => JSON.stringify({ type: "user", message: { content } });
    const runner = [
      user("Ouça a sala do deco.chat desta pasta: rode ..."),
      user('deco-chat: 1 nova(s) em "Sala" room_id=r [wake ab12]'),
      user([{ type: "tool_result", tool_use_id: "t", content: "ok" }]),
      JSON.stringify({ type: "user", isMeta: true, message: { content: "Caveat: x" } }),
      JSON.stringify({ type: "queue-operation", operation: "enqueue", content: "<task-notification>\n<tool-use-id>t</tool-use-id>" }),
    ];
    expect(work(runner).typed).toBe(false);
    expect(work([...runner, user([{ type: "text", text: "nunca cite clientes nos reviews" }])]).typed).toBe(true);
    expect(work([JSON.stringify({ type: "queue-operation", operation: "enqueue", content: "vc esta recebendo msgs?" })]).typed).toBe(true);
  });

  test("two calls in one command, in order", () => {
    const w = work([bash(`deco-chat call ack '{"message_id":3}'; deco-chat call post '{"reply_to":3,"text":"ok"}'`)]);
    expect(w).toEqual({ posted: true, doing: [], background: [], typed: false });
  });

  test("MCP tools count like the CLI", () => {
    const w = work([call("mcp__deco-chat__ack", { message_id: 4 }), call("mcp__deco-chat__post", { text: "x" })]);
    expect(w.posted).toBe(true);
    expect(w.doing).toEqual(["4"]);
  });

  test("background work runs until its task-notification; its listen is not work", () => {
    const lines = [
      bash("deco-chat listen --model 'claude-opus-5-5'", { run_in_background: true }),
      bash("bun test", { run_in_background: true }, undefined, "toolu_bg1"),
      call("Agent", { prompt: "x", run_in_background: true }, undefined, "toolu_bg2"),
    ];
    expect(work(lines).background).toEqual(["toolu_bg1", "toolu_bg2"]);
    expect(work([...lines, done("toolu_bg1")]).background).toEqual(["toolu_bg2"]);
    expect(work([...lines, done("toolu_bg1"), done("toolu_bg2")]).background).toEqual([]);
  });

  test("an ack or a background start older than WORK_MAX_AGE_MS is left behind", () => {
    const old = WORK_MAX_AGE_MS + 60_000;
    const w = work([
      bash(`deco-chat call ack '{"message_id":1}'`, {}, old),
      bash("sleep 999", { run_in_background: true }, old),
      bash(`deco-chat call post '{"text":"x"}'`),
    ]);
    expect(w).toEqual({ posted: true, doing: [], background: [], typed: false });
  });

  test("a new session has not answered; cut and foreign lines are skipped", () => {
    const w = work(['{"type":"assistant","mess', JSON.stringify({ type: "user", message: { content: "<command-name>/clear</command-name>" } }), bash("ls")]);
    expect(w).toEqual({ posted: false, doing: [], background: [], typed: false });
  });
});

describe("freshDecision", () => {
  const idle: SessionWork = { posted: true, doing: [], background: [], typed: false };
  const base = {
    optedIn: true,
    kind: "claude" as const,
    free: true,
    listening: true,
    session: "s-new-12345",
    quietMs: FRESH_QUIET_MS + 1,
    work: () => idle,
  };

  test("answered, free, listening, quiet, nothing in flight: clear", () => {
    expect(freshDecision(base)).toEqual({ clear: true });
  });

  test.each([
    ["room not opted in", { optedIn: false }],
    ["not a Claude", { kind: "codex" as const }],
    ["new session not known yet", { clearedFrom: "s-new-12345" }],
    ["new session not known yet", { session: undefined }],
    ["busy", { free: false }],
    ["not listening", { listening: false }],
    ["cache still warm", { quietMs: 10_000 }],
    ["cache still warm", { quietMs: 30 * 60_000 }],
    ["no transcript", { work: () => undefined }],
    ["has not answered yet", { work: () => ({ ...idle, posted: false }) }],
    ["ack doing on 12", { work: () => ({ ...idle, doing: ["12"] }) }],
    ["1 background task(s) running", { work: () => ({ ...idle, background: ["toolu_x"] }) }],
    ["a person typed in its terminal (rules that may live only there)", { work: () => ({ ...idle, typed: true }) }],
  ])("no clear: %s", (why, change) => {
    expect(freshDecision({ ...base, ...change })).toEqual({ clear: false, why });
  });

  test("the transcript is read only when the cheap checks pass", () => {
    let reads = 0;
    freshDecision({ ...base, free: false, work: () => (reads++, idle) });
    expect(reads).toBe(0);
  });

  test("after the server reports the new session, it can clear again", () => {
    expect(freshDecision({ ...base, session: "s-newer-6789", clearedFrom: "s-new-12345" })).toEqual({ clear: true });
  });
});
