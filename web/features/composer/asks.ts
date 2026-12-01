import type { Message, Room } from "../../../shared/room";
import { messageById } from "../chat/privacy";
import {
  answerOf,
  canAnswer,
  choicesOf,
  type Choices,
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
  return room.messages
    .filter(
      (message) =>
        message.thread === thread &&
        !message.deleted &&
        ownAsk(room, message) &&
        canAnswer(room, message) &&
        !choicesOf(message.choices)?.closed,
    )
    .sort((a, b) => a.id - b.id);
}

/** The thread body does not draw this message: it is a question the composer holds now. */
export const heldByComposer = (room: Room, message: Message) =>
  ownAsk(room, message) &&
  canAnswer(room, message) &&
  !choicesOf(message.choices)?.closed;

/** Your answer to your Claude's question: the compact line of the question says it, so the body leaves it out. Only
 *  the answer that the line says (the first one, `answerOf`): a second reply to the same question stays in the body. */
export function askAnswer(room: Room, message: Message) {
  if (message.kind || message.author !== room.me || !message.reply_to)
    return false;
  const parent = messageById(room, message.reply_to);
  if (!parent) return !!message.answers_ask;
  return ownAsk(room, parent) && answerOf(room, parent)?.id === message.id;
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
export function askDone(room: Room, message: Message): AskDone | null {
  if (!ownAsk(room, message)) return null;
  const answer = answerOf(room, message);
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
 *  are left out. */
export const threadBody = <M extends Message>(room: Room, list: readonly M[]) =>
  list.filter(
    (message) => !heldByComposer(room, message) && !askAnswer(room, message),
  );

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
export const pendingAgentQuestion = (room: Room, thread: string) =>
  room.messages.some(
    (message) =>
      message.thread === thread &&
      !message.deleted &&
      message.kind === "agent" &&
      !!choicesOf(message.choices) &&
      !choicesOf(message.choices)?.closed &&
      !answerOf(room, message),
  );

/** Who posted it: a person, or one agent (its human's account and its own @name). */
const poster = (message: Message) =>
  message.kind === "agent"
    ? `agent:${message.author}:${message.agent_name ?? ""}`
    : `person:${message.author}`;

/** High confidence that the thread is finished (Gimenes, thread 3fc92ba9): an agent posted its delivery (`done: true`,
 *  tag "done") and nobody else posted after it. A later post by anyone else undoes it; the next delivery arms it again.
 *  Only then does the mark-done request open expanded; otherwise it starts collapsed (the composer's pill). */
export function threadLaunched(room: Room, thread: string): boolean {
  if (thread === "main" || !room.members.includes(room.me)) return false;
  const epic = room.epics.find((item) => item.id === thread);
  if (!epic || epic.done || pendingAgentQuestion(room, thread)) return false;
  let marker: string | null = null;
  for (const message of room.messages
    .filter((item) => item.thread === thread && !item.deleted)
    .sort((a, b) => a.id - b.id)) {
    if (message.kind === "agent" && message.tag === "done")
      marker = poster(message);
    else if (marker && poster(message) !== marker) marker = null;
  }
  return marker !== null;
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
