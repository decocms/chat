import type { Message, Room } from "../../../shared/room";
import { messageById } from "../chat/privacy";
import {
  answerOf,
  canAnswer,
  choicesOf,
  replyIndex,
  type Choices,
  type ReplyIndex,
} from "../chat-interactive/eligibility";

// "The composer becomes the request" (PO, Dec 2026, variant E): a question of your own Claude (the plugin's hooks:
// ⏸ permission or plan, ❓ question) that waits on you in this thread takes the composer's place. It does not show in
// the thread body while it waits; once answered, the thread shows one compact line. Both rows stay private to you
// (src/privateAsk.ts), so nobody else sees any of this.

/** The openers of claude-plugin/hooks/permission.sh and question.sh (the client twin of src/privateAsk.ts). */
const OPENER =
  /^(⏸ Seu Claude (pede permissão|quer seguir)|❓ Seu Claude pergunta)/;

export type AskKind = "permission" | "plan" | "question";

/** A question of your Claude, from its message: whether it is still open does not matter here. */
export const ownAsk = (room: Room, message: Message | undefined) =>
  !!message &&
  message.kind === "agent" &&
  message.author === room.me &&
  OPENER.test(message.text || "") &&
  !!choicesOf(message.choices);

/** The questions of your Claude that wait on you in this thread, the oldest first. */
export function composerAsks(room: Room, thread: string): Message[] {
  if (!room.members.includes(room.me)) return [];
  const replies = replyIndex(room.messages);
  return room.messages
    .filter(
      (message) =>
        message.thread === thread &&
        !message.deleted &&
        ownAsk(room, message) &&
        canAnswer(room, message, replies) &&
        !choicesOf(message.choices)?.closed,
    )
    .sort((a, b) => a.id - b.id);
}

/** The thread body does not draw this message: it is a question the composer holds now. */
export const heldByComposer = (
  room: Room,
  message: Message,
  replies?: ReplyIndex,
) =>
  ownAsk(room, message) &&
  canAnswer(room, message, replies) &&
  !choicesOf(message.choices)?.closed;

/** Your answer to your Claude's question: the compact line of the question says it, so the body leaves it out. Only
 *  the answer that the line says (the first one, `answerOf`): a second reply to the same question stays in the body. */
export function askAnswer(room: Room, message: Message, replies?: ReplyIndex) {
  if (message.kind || message.author !== room.me || !message.reply_to)
    return false;
  const parent = messageById(room, message.reply_to);
  if (!parent) return !!message.answers_ask;
  return (
    ownAsk(room, parent) && answerOf(room, parent, replies)?.id === message.id
  );
}

/** What the request shows: its kind (the component names it), an optional short header (a tool, a question's header) and the body (Markdown). */
export function askView(message: Message): {
  kind: AskKind;
  header: string;
  body: string;
} {
  const text = (message.text || "").replace(
    /\n*Só vale a resposta da sua conta logada aqui\.?\s*$/,
    "",
  );
  if (/^⏸ Seu Claude quer seguir/.test(text))
    return {
      kind: "plan",
      header: "",
      body: text.replace(/^[^\n]*\n*/, "").trim(),
    };
  if (/^⏸/.test(text)) {
    // "⏸ Seu Claude pede permissão: **Bash** · Publica o tema\n`shopify theme push`"
    const first = text.split("\n")[0] ?? "",
      rest = text.slice(first.length).trim();
    const head = first.replace(/^⏸ Seu Claude pede permissão:?\s*/, "");
    const tool = head.match(/^\*\*([^*]+)\*\*/)?.[1] ?? "";
    const about = head.replace(/^\*\*[^*]+\*\*\s*(·\s*)?/, "").trim();
    return {
      kind: "permission",
      header: tool,
      body: [about, rest].filter(Boolean).join("\n\n"),
    };
  }
  const first = text.split("\n")[0] ?? "";
  return {
    kind: "question",
    header: first.match(/·\s*\*\*([^*]+)\*\*/)?.[1] ?? "",
    body: text.slice(first.length).trim(),
  };
}

/** The options of the request: the question's, and "Outra coisa…" last (the composer adds it). */
export const askChoices = (message: Message): Choices =>
  choicesOf(message.choices) ?? { options: [], multi: false, closed: false };

/** The text that answers the question: one option, the picked options of a multi-select (" · ", as ChoicesView),
 *  or what the person typed. */
export function answerText(
  choices: Choices,
  picked: readonly number[],
  other: string,
): string {
  const typed = other.trim();
  const labels = [...picked]
    .sort((a, b) => a - b)
    .flatMap((index) => choices.options[index] ?? []);
  if (choices.multi) return [...labels, ...(typed ? [typed] : [])].join(" · ");
  return labels[0] ?? typed;
}

/** What `permission_wait` (src/agent.ts) reads as an approval; any other answer to a permission or a plan is a deny. */
const APPROVAL = /^\s*(aprovar|aprovo|sim|yes|allow|approve|ok)\b/i;

/** The text that the composer sends as your reply to `parent`. A reply to your Claude's permission or plan is a deny
 *  unless it is exactly one of its options: `permission_wait` reads a text that starts like "ok" or "sim" as an
 *  approval, so a typed answer ("Outra coisa…") goes with "Negar: " first. */
export function askReplyText(
  room: Room,
  parent: Message | undefined,
  text: string,
): string {
  if (!parent || !ownAsk(room, parent) || askView(parent).kind === "question")
    return text;
  const typed = text.trim();
  if (!typed || askChoices(parent).options.includes(typed)) return text;
  return /^\s*negar\b/i.test(typed) ? text : `Negar: ${typed}`;
}

export type AskDone = {
  state: "approved" | "denied" | "answered" | "terminal";
  /** The answer's own text, for "answered", or the reason typed with a deny (the component names the other states). */
  label: string;
  ts: number;
};

/** The compact line of an answered (or closed) question of yours; none while it waits or when it is not one. */
export function askDone(
  room: Room,
  message: Message,
  replies?: ReplyIndex,
): AskDone | null {
  if (!ownAsk(room, message)) return null;
  const answer = answerOf(room, message, replies);
  if (answer) {
    const permission = askView(message).kind !== "question",
      text = answer.text.replace(/\s+/g, " ").trim();
    const short = (value: string) =>
      value.length > 80 ? `${value.slice(0, 79)}…` : value;
    if (!permission)
      return { state: "answered", label: short(text), ts: answer.ts };
    if (APPROVAL.test(text))
      return { state: "approved", label: "", ts: answer.ts };
    return {
      state: "denied",
      label: short(text.replace(/^\s*negar\b:?\s*/i, "")),
      ts: answer.ts,
    };
  }
  const choices = choicesOf(message.choices);
  // "Aprovar tudo" approved it on the server (src/agent.ts permission_wait).
  if (choices?.auto) return { state: "approved", label: "", ts: message.ts };
  if (choices?.closed) return { state: "terminal", label: "", ts: message.ts };
  return null;
}

/** The thread body as the person sees it: the questions the composer holds and the answers that a compact line says
 *  are left out. The replies are read once for the whole list. */
export const threadBody = <M extends Message>(
  room: Room,
  list: readonly M[],
  replies: ReplyIndex = replyIndex(room.messages),
) =>
  list.filter(
    (message) =>
      !heldByComposer(room, message, replies) &&
      !askAnswer(room, message, replies),
  );

/** An approved permission of your Claude (not a plan, not a question): consecutive ones of one agent fold into one row. */
export const approvedPermission = (
  room: Room,
  message: Message,
  replies?: ReplyIndex,
) =>
  askDone(room, message, replies)?.state === "approved" &&
  askView(message).kind === "permission";

/** A thread whose tasks are all done waits on a person to mark it done (Gimenes #4249). When no question of your
 *  Claude waits here, the composer asks it (the 6th case of variant E, "marcar feito"). Only a member can mark it. */
export function offersMarkDone(room: Room, thread: string): boolean {
  if (thread === "main" || !room.members.includes(room.me)) return false;
  const epic = room.epics.find((item) => item.id === thread);
  return (
    !!epic &&
    !epic.done &&
    epic.tasks.length > 0 &&
    epic.tasks.every((task) => task.status === "done")
  );
}

/** An agent's question with options in this thread that nobody answered and nobody closed (Gimenes, thread 44d5661f):
 *  while it waits, the thread is not finished, so the composer stays the normal one and does not ask to mark it done. */
export function pendingAgentQuestion(room: Room, thread: string) {
  const replies = replyIndex(room.messages);
  return room.messages.some(
    (message) =>
      message.thread === thread &&
      !message.deleted &&
      message.kind === "agent" &&
      !!choicesOf(message.choices) &&
      !choicesOf(message.choices)?.closed &&
      !answerOf(room, message, replies),
  );
}

/** High confidence that the thread is finished (Gimenes, threads 3fc92ba9, 8a75ea69 and 3e2eade2): an agent posted that
 *  the work was launched (`shipped: true`, pt "lançado": merged and deployed, or the thread's goal fully delivered),
 *  nobody posted after it and no task is open. `done: true` alone does not count: agents use it for an opened PR, an
 *  answer or a partial result. A later post by anyone (the same agent too) undoes it; the next launch arms it again.
 *  Only then does the mark-done request open expanded; otherwise (all tasks done, offersMarkDone) it starts collapsed
 *  as the composer's pill. */
export function threadLaunched(room: Room, thread: string): boolean {
  if (thread === "main" || !room.members.includes(room.me)) return false;
  const epic = room.epics.find((item) => item.id === thread);
  if (!epic || epic.done || pendingAgentQuestion(room, thread)) return false;
  if (epic.tasks.some((task) => task.status !== "done")) return false;
  let marker = false;
  for (const message of room.messages
    .filter((item) => item.thread === thread && !item.deleted)
    .sort((a, b) => a.id - b.id)) {
    marker = message.kind === "agent" && message.shipped === true;
  }
  return marker;
}

// "Ainda não" on the mark-done request: it does not ask again in this thread for this tab's session.
const DISMISSED = "deco-chat:mark-done-dismissed";
const dismissedHere = new Set<string>();
const stored = (): string[] => {
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(DISMISSED) ?? "[]");
    return Array.isArray(list)
      ? list.filter((item) => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};
/** The key of a thread for "Ainda não": your account, the room and the thread. */
export const markDoneKey = (room: Room, thread: string) =>
  `${room.me}:${room.id}:${thread}`;
export const markDoneDismissed = (key: string) =>
  dismissedHere.has(key) || stored().includes(key);
export function dismissMarkDone(key: string) {
  dismissedHere.add(key);
  try {
    sessionStorage.setItem(
      DISMISSED,
      JSON.stringify([...new Set([...stored(), key])].slice(-200)),
    );
  } catch {
    // No storage (a private window): the tab's memory keeps it.
  }
}

/** A permission's tool without the `mcp__<server>__` of an MCP tool: the server is a small label of its own. */
export function permissionTool(header: string): {
  tool: string;
  server: string;
} {
  const mcp = header.match(/^mcp__(.+?)__(.+)$/);
  return mcp ? { tool: mcp[2], server: mcp[1] } : { tool: header, server: "" };
}

/** The line of a run of approved permissions: its tools by count (the most used first, ties in the order they came),
 *  the first `top` of them, how many other tools, and the MCP servers. "" is a permission with no tool. */
export function approvalSummary(list: readonly Message[], top = 2) {
  const tools = new Map<string, number>(),
    servers = new Set<string>();
  for (const message of list) {
    const { tool, server } = permissionTool(askView(message).header);
    tools.set(tool, (tools.get(tool) ?? 0) + 1);
    if (server) servers.add(server);
  }
  const counted = [...tools].map(([tool, count]) => ({ tool, count }));
  counted.sort((a, b) => b.count - a.count);
  return {
    total: list.length,
    tools: counted.slice(0, top),
    rest: Math.max(0, counted.length - top),
    servers: [...servers],
  };
}
