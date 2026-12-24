import { ASK_LIFE_MS, type Message, type Room } from "../../../shared/room";
import { messageById } from "../chat/privacy";
import type { AskLineKind } from "../chat/model";
import { permissionParts } from "../chat-interactive/permissionInput";
import { proposedRule } from "../../../shared/approveRules";

/** A rule's key: its tool and, optionally, its host. */
export type ApproveRuleKey = { tool: string; host?: string };
import {
  answerOf,
  canAnswer,
  choicesOf,
  replyIndex,
  type Choices,
  type ReplyIndex,
} from "../chat-interactive/eligibility";

// A question of your own Claude (the plugin's hooks: ⏸ permission or plan, ❓ question) that waits on you in this
// thread is one row of the composer's slot (ComposerSlot), which opens on a press (AskCard). It does not show in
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

/** Too old to answer in the room: whatever asked it stopped waiting (shared/room.ts ASK_LIFE_MS). */
export const askExpired = (message: Message, now = Date.now()) =>
  now - message.ts > ASK_LIFE_MS;

/** The questions of your Claude that wait on you in this thread, the oldest first. */
export function composerAsks(
  room: Room,
  thread: string,
  now = Date.now(),
): Message[] {
  if (!room.members.includes(room.me)) return [];
  const replies = replyIndex(room.messages);
  return room.messages
    .filter(
      (message) =>
        message.thread === thread &&
        !message.deleted &&
        ownAsk(room, message) &&
        canAnswer(room, message, replies) &&
        !choicesOf(message.choices)?.closed &&
        !askExpired(message, now),
    )
    .sort((a, b) => a.id - b.id);
}

/** The thread body does not draw this message: it is a question the composer holds now. */
export const heldByComposer = (
  room: Room,
  message: Message,
  replies?: ReplyIndex,
  now = Date.now(),
) =>
  ownAsk(room, message) &&
  canAnswer(room, message, replies) &&
  !choicesOf(message.choices)?.closed &&
  !askExpired(message, now);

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
  // The runner's question from a terminal menu (cli/deco-chat.ts screenAsk) has it on the first line:
  // "❓ Seu Claude pergunta no terminal: <question>". Without this the request showed only its options.
  const inline = first.match(
    /^❓ Seu Claude pergunta no terminal:\s*(.+)$/,
  )?.[1];
  return {
    kind: "question",
    header: first.match(/·\s*\*\*([^*]+)\*\*/)?.[1] ?? "",
    body: [inline?.trim(), text.slice(first.length).trim()]
      .filter(Boolean)
      .join("\n\n"),
  };
}

/** The request's title, as a `t()` key. */
export const askTitle = (kind: AskKind) =>
  kind === "plan"
    ? "Seu Claude quer seguir com este plano"
    : kind === "permission"
      ? "Seu Claude pede permissão"
      : "Seu Claude pergunta";

/** The same on a phone's row, where the full title takes the detail's place. */
export const askShort = (kind: AskKind) =>
  kind === "plan"
    ? "Tem um plano"
    : kind === "permission"
      ? "Pede permissão"
      : "Pergunta";

/** The request on one line, for its row: the tool or the question's header, then what it asks, as plain text. */
export function askSummary(message: Message): string {
  const { kind, header, body } = askView(message);
  let text = body;
  if (kind === "permission") {
    const { about, input } = permissionParts(body, header);
    text =
      about ||
      (input.kind === "code"
        ? input.text
        : input.kind === "fields"
          ? (input.fields[0]?.value ?? "")
          : "");
  }
  return [permissionTool(header).tool, text]
    .map((part) =>
      part
        .replace(/\*\*|`|^(?:[#>]+|[-*]|\d+\.) /gm, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join(" · ")
    .slice(0, 160);
}

/** The options of the request: the question's, and "Outra coisa…" last (the composer adds it). */
export const askChoices = (message: Message): Choices =>
  choicesOf(message.choices) ?? { options: [], multi: false, closed: false };

/** The rule that "Aprovar sempre" makes for a permission of your Claude (shared/approveRules.ts): its tool, and the
 *  host of its URLs. Null for a plan or a question, an ask from an older hook (no target), Bash, or URLs on two hosts. */
export function askRule(message: Message): ApproveRuleKey | null {
  if (askView(message).kind !== "permission") return null;
  const target = askChoices(message).target;
  return target ? proposedRule(target) : null;
}

/** The option that makes the rule, right after Aprovar in a permission's options: "Aprovar sempre para
 *  studio.decocms.com", or the tool's name when the rule has no host. */
export function alwaysLabel(
  rule: ApproveRuleKey,
  t: (key: string, vars?: Record<string, string>) => string,
) {
  return t("Aprovar sempre para {target}", { target: rule.host ?? rule.tool });
}

/** What a rule approves, in words: "navigate em studio.decocms.com" (the rule list in Equipe). */
export function ruleText(
  rule: ApproveRuleKey,
  t: (key: string, vars?: Record<string, string>) => string,
) {
  return rule.host
    ? t("{tool} em {host}", { tool: rule.tool, host: rule.host })
    : t("{tool}, qualquer entrada", { tool: rule.tool });
}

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
  /** terminal: it went to the terminal (closed there, or too old to answer here); dismissed: you closed it here. */
  state: "approved" | "denied" | "answered" | "terminal" | "dismissed";
  /** The answer's own text, for "answered", or the reason typed with a deny (the component names the other states). */
  label: string;
  ts: number;
};

/** The compact line of an answered (or closed) question of yours; none while it waits or when it is not one. */
export function askDone(
  room: Room,
  message: Message,
  replies?: ReplyIndex,
  now = Date.now(),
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
  if (choices?.dismissed)
    return { state: "dismissed", label: "", ts: message.ts };
  if (choices?.closed || askExpired(message, now))
    return { state: "terminal", label: "", ts: message.ts };
  return null;
}

/** The thread body as the person sees it: the questions the composer holds and the answers that a compact line says
 *  are left out. The replies are read once for the whole list. */
export const threadBody = <M extends Message>(
  room: Room,
  list: readonly M[],
  replies: ReplyIndex = replyIndex(room.messages),
  now = Date.now(),
) =>
  list.filter(
    (message) =>
      !heldByComposer(room, message, replies, now) &&
      !askAnswer(room, message, replies),
  );

/** An approved permission of your Claude (not a plan, not a question): consecutive ones of one agent fold into one row. */
/** Which answered (or closed) questions of your Claude are system lines of the chat (Gimenes, after #1148): their
 *  compact line folds with presence lines, reminders and deploy banners ("group"). A question that still waits is not
 *  one (it is in the composer). One that started a thread, or has a reply here other than its own answer, keeps a
 *  line of its own ("alone"). */
export function askLines(
  room: Room,
  replies: ReplyIndex = replyIndex(room.messages),
): (message: Message) => AskLineKind {
  return (message) => {
    if (message.deleted || !askDone(room, message, replies)) return null;
    if (room.epics.some((epic) => epic.from_msg === message.id)) return "alone";
    const answer = answerOf(room, message, replies);
    // Only a reply in the same thread counts: one in another thread shows nothing here.
    return (replies.get(message.id) ?? []).some(
      (reply) => reply.id !== answer?.id && reply.thread === message.thread,
    )
      ? "alone"
      : "group";
  };
}

export const approvedPermission = (
  room: Room,
  message: Message,
  replies?: ReplyIndex,
) =>
  askDone(room, message, replies)?.state === "approved" &&
  askView(message).kind === "permission";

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
