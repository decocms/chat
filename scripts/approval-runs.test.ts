// Approved permissions of one agent in a row fold into one chat row (owner's pick "B", Dec 2026), and the reply index
// that askDone reads once per room change instead of once per row.
import { describe, expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import {
  answerOf,
  replyIndex,
} from "../web/features/chat-interactive/eligibility";
import {
  approvalSummary,
  approvedPermission,
  askAnswer,
  askDone,
  heldByComposer,
  permissionTool,
  threadBody,
} from "../web/features/composer/asks";
import { foldMessages, type FoldAsks } from "../web/features/chat/model";
import { windowStart } from "../web/features/chat-viewport/controller";

const ME = "me@test";
const permission = (tool: string) =>
  `⏸ Seu Claude pede permissão: **${tool}** · faz algo\n\nSó vale a resposta da sua conta logada aqui.`;
/** A minute ago: a question older than ASK_LIFE_MS is closed by its age. */
const T0 = Date.now() - 60_000;
const ask = (
  id: number,
  tool = "mcp__claude-in-chrome__computer",
  extra: Partial<Message> & { closed?: boolean | "auto" } = {},
): Message => {
  const { closed, ...rest } = extra;
  return {
    id,
    thread: "main",
    author: ME,
    ts: T0 + 1_000 * id,
    text: permission(tool),
    kind: "agent",
    agent_name: "claude",
    choices: JSON.stringify({
      options: ["Aprovar", "Negar"],
      ...(closed ? { closed } : {}),
    }),
    ...rest,
  };
};
const reply = (id: number, to: number, text = "Aprovar"): Message => ({
  id,
  thread: "main",
  author: ME,
  ts: T0 + 1_000 * id + 500,
  text,
  kind: null,
  reply_to: to,
});
const roomWith = (messages: Message[]): Room => ({
  id: "r",
  me: ME,
  book: { title: "Sala", owner: ME },
  members: [ME],
  online: [],
  messages,
  typing: {},
  suggestions: [],
  epics: [],
});
/** The chat's fold (Chat.svelte): the answers that a compact line says are left out, then the runs fold. */
function rows(room: Room) {
  const replies = replyIndex(room.messages);
  const asks: FoldAsks = {
    approved: (m) => approvedPermission(room, m, replies),
    held: (m) => heldByComposer(room, m, replies),
  };
  return foldMessages(
    room.messages.filter((m) => !askAnswer(room, m, replies)),
    asks,
  ).map((row) =>
    row.approvals
      ? { run: row.approvals.map((m) => m.id), id: row.id }
      : row.id,
  );
}

describe("the reply index", () => {
  // The answerOf before the index: a filter and a sort over the whole room for each call.
  const oldAnswerOf = (room: Room, message: Message) =>
    room.messages
      .filter(
        (answer) =>
          answer.reply_to === message.id &&
          answer.author === message.author &&
          answer.kind !== "agent",
      )
      .sort((a, b) => a.id - b.id)[0];

  test("answers exactly as the old answerOf, for every message", () => {
    const messages: Message[] = [];
    // A mix: answers out of id order, other people's replies, an agent's reply, second replies, replies to plain messages.
    for (let id = 1; id <= 200; id++) {
      const to = (id * 7) % id || Math.max(1, id - 3);
      const author = id % 5 === 0 ? "you@test" : ME;
      messages.push(
        id % 4 === 0
          ? ask(id)
          : {
              id,
              thread: "main",
              author,
              ts: id,
              text: "Aprovar",
              kind: id % 11 === 0 ? "agent" : null,
              reply_to: id % 3 === 0 ? null : to,
            },
      );
    }
    const room = roomWith(messages.reverse());
    const replies = replyIndex(room.messages);
    for (const message of room.messages) {
      expect(answerOf(room, message, replies)?.id).toBe(
        oldAnswerOf(room, message)?.id,
      );
      expect(answerOf(room, message)?.id).toBe(oldAnswerOf(room, message)?.id);
    }
  });

  test("threadBody and askDone read the same with or without the index", () => {
    const room = roomWith([ask(1), reply(2, 1), ask(3), reply(4, 3, "Negar")]);
    const replies = replyIndex(room.messages);
    expect(threadBody(room, room.messages).map((m) => m.id)).toEqual(
      threadBody(room, room.messages, replies).map((m) => m.id),
    );
    expect(askDone(room, room.messages[0]!, replies)?.state).toBe("approved");
    expect(askDone(room, room.messages[2]!, replies)?.state).toBe("denied");
  });
});

describe("the fold of approvals", () => {
  test("approved permissions of one agent in a row are one row, keyed by the first", () => {
    const room = roomWith([
      { ...ask(1), kind: null, text: "faz o deploy", choices: null },
      ask(2),
      reply(3, 2),
      ask(4, "mcp__claude-in-chrome__javascript_tool"),
      reply(5, 4),
      ask(6, "Bash"),
      reply(7, 6, "ok"),
      { ...ask(8), kind: null, text: "pronto", choices: null },
    ]);
    expect(rows(room)).toEqual([1, { run: [2, 4, 6], id: 2 }, 8]);
  });

  test("a run of one is the line of today", () => {
    const room = roomWith([ask(1), reply(2, 1)]);
    expect(rows(room)).toEqual([1]);
  });

  test("a denied permission breaks the run and stays its own line", () => {
    const room = roomWith([
      ask(1),
      reply(2, 1),
      ask(3),
      reply(4, 3),
      ask(5),
      reply(6, 5, "Negar: não mexe no localStorage"),
      ask(7),
      reply(8, 7),
      ask(9),
      reply(10, 9),
    ]);
    expect(rows(room)).toEqual([
      { run: [1, 3], id: 1 },
      5,
      { run: [7, 9], id: 7 },
    ]);
  });

  test("a permission that still waits is never folded: it stays in the composer and breaks the run", () => {
    const room = roomWith([
      ask(1),
      reply(2, 1),
      ask(3),
      reply(4, 3),
      ask(5),
      ask(6),
      reply(7, 6),
    ]);
    const replies = replyIndex(room.messages);
    expect(heldByComposer(room, room.messages[4]!, replies)).toBe(true);
    expect(rows(room)).toEqual([{ run: [1, 3], id: 1 }, 6]);
  });

  test("approvals of 'Aprovar tudo' (closed: auto) fold; one that went to the terminal breaks", () => {
    const room = roomWith([
      ask(1, undefined, { closed: "auto" }),
      ask(2, undefined, { closed: "auto" }),
      ask(3),
      reply(4, 3),
      ask(5, undefined, { closed: true }),
      ask(6, undefined, { closed: "auto" }),
    ]);
    expect(rows(room)).toEqual([{ run: [1, 2, 3], id: 1 }, 5, 6]);
  });

  test("two agents in a row are two runs; a plan or a question is not a permission", () => {
    const room = roomWith([
      ask(1),
      reply(2, 1),
      ask(3),
      reply(4, 3),
      ask(5, undefined, { agent_name: "claude-2" }),
      reply(6, 5),
      ask(7, undefined, { agent_name: "claude-2" }),
      reply(8, 7),
      {
        ...ask(9),
        text: "⏸ Seu Claude quer seguir este plano\n\n1. tudo",
      },
      reply(10, 9),
      ask(11, undefined, { agent_name: "claude-2" }),
      reply(12, 11),
    ]);
    expect(rows(room)).toEqual([
      { run: [1, 3], id: 1 },
      { run: [5, 7], id: 5 },
      9,
      11,
    ]);
  });
});

describe("the run's line", () => {
  test("tools without the mcp prefix, by count, the first two and +N, the servers apart", () => {
    expect(permissionTool("mcp__claude-in-chrome__computer")).toEqual({
      tool: "computer",
      server: "claude-in-chrome",
    });
    expect(permissionTool("Bash")).toEqual({ tool: "Bash", server: "" });
    const tools = [
      ...Array(7).fill("mcp__claude-in-chrome__computer"),
      ...Array(5).fill("mcp__claude-in-chrome__javascript_tool"),
      ...Array(4).fill("mcp__claude-in-chrome__navigate"),
      ...Array(4).fill("mcp__claude-in-chrome__tabs_create_mcp"),
      "mcp__claude-in-chrome__get_page_text",
      "Bash",
    ] as string[];
    const summary = approvalSummary(tools.map((tool, i) => ask(i + 1, tool)));
    expect(summary).toEqual({
      total: 22,
      tools: [
        { tool: "computer", count: 7 },
        { tool: "javascript_tool", count: 5 },
      ],
      rest: 4,
      servers: ["claude-in-chrome"],
    });
  });
});

describe("the chat's window", () => {
  test("counts a run as one row and never starts inside one", () => {
    // Rows: 1 · [2..23] · 24 · 25. Joined: each of 3..23 joins the one before it.
    const all = Array.from({ length: 25 }, (_, i) => i + 1);
    const joins = (previous: number, current: number) =>
      previous >= 2 && current <= 23;
    expect(windowStart(all, 25, 2, joins)).toBe(23);
    expect(windowStart(all, 25, 3, joins)).toBe(1);
    expect(windowStart(all, 25, 4, joins)).toBe(0);
    expect(windowStart(all, 25, 60, joins)).toBe(0);
    // Without runs it is the old window: `count` messages.
    expect(windowStart(all, 25, 8, () => false)).toBe(17);
  });
});
