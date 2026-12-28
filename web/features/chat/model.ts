import { isChatNotice } from "../../../shared/dm";
import { WEBHOOK_KIND } from "../../../shared/webhookBot";
import { chatMoment, deviceLocale } from "./time";
import {
  agentFullForms,
  agentTagOf,
  canonicalText,
  parseRefs,
  refTags,
  type RefAgents,
} from "../../../shared/refs";
import { mentionLinks } from "../../../shared/inline/mention";
import { CHANNEL_KIND, channelBotId } from "../../../shared/channelBot";
import { foldHandle } from "../../../shared/mention";
import { mentionedIn } from "../../../shared/threadForYou";
import {
  flatText,
  relabelLinks,
  type Names,
} from "../../../shared/inline/flatten";
import { lineById } from "../../../shared/replica/privacy";
import { isCallNote } from "../../../shared/call";
import type { Ack, Message, Room } from "../../../shared/room";
import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
import type { RichAuthor } from "../rich-text/types";
import type { Work } from "./presenceLine";
import { isGroupBook } from "../room-scope/groupBook";
type Receipt = NonNullable<Room["receipts"]>[number];
function lastWhere<T>(
  rows: readonly T[],
  predicate: (row: T) => boolean,
): T | undefined {
  for (let index = rows.length - 1; index >= 0; index--)
    if (predicate(rows[index])) return rows[index];
  return undefined;
}
export const prettyModel = (value: string) =>
  value.replace(
    /^claude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)(?:-\d{8})?$/i,
    (_, family: string, a: string, b: string) =>
      `Claude ${family[0].toUpperCase()}${family.slice(1)} ${a}.${b}`,
  );
/** The marker of a message from a webhook (feat/webhook-server). One place, so a different marker is one line. */
export const isWebhook = (m: { agent_kind?: string | null }) =>
  m.agent_kind === WEBHOOK_KIND;
/** A bot's message (a webhook or a channel seat): it gets the generic "BOT" tag. */
export const isBot = (m: { agent_kind?: string | null }) =>
  isWebhook(m) || m.agent_kind === CHANNEL_KIND;
/** A bot's synthetic owner (a channel bot's `bot-<id>@channel.invalid`, a webhook's `hook-<id>@webhook.invalid`): no
 *  person, and never shown to anyone. */
export const isBotOwner = (email: string) =>
  !!channelBotId(email) || email.endsWith("@webhook.invalid");
/** An agent with its person, as its rows sign ("claude-3 de Ana", "Ana's claude-3"); a bot by its own name alone
 *  ("dex"): its owner is internal (Gimenes, thread 0865958b). */
export const agentOfPerson = (
  vb: Pick<ChatBridge, "t" | "name">,
  via: string,
  email: string,
) =>
  isBotOwner(email)
    ? via
    : vb.t("{via} de {who}", { via, who: vb.name(email) });
/** An agent message's name in its row (messageAuthor): its @name, else the model of an older message. */
const agentLabel = (m: ChatMessage) =>
  m.kind === "agent" ? m.agent_name || m.via || null : null;
/** The message is drawn as a follow-up of the previous one (no avatar, no name). A reply always starts its own group:
 *  the "seen" merge (messageFooters) uses this same rule, or a run of agent replies, each with its own name, lost the
 *  row under each one and the groups sat glued together. */
export const continues = (
  previous: ChatMessage | undefined,
  current: ChatMessage,
) =>
  !!previous &&
  !current.reply_to &&
  previous.author === current.author &&
  (previous.kind || null) === (current.kind || null) &&
  (previous.tag || null) === (current.tag || null) &&
  // Two agents of one person (@lek, @averdrian) share the author: each keeps its own name.
  agentLabel(previous) === agentLabel(current) &&
  current.ts - previous.ts < 5 * 60_000 &&
  // In the Inbox, chat's official notice and chat's summary are two lines, each with its own mark.
  isChatNotice(previous) === isChatNotice(current) &&
  !previous.poll &&
  !current.poll;
export const isNotice = (m: ChatMessage) =>
  m.author === "ai" &&
  (m.tag === "notice" ||
    m.tag === "done" ||
    /^↩ (Reabri|I reopened)/.test(m.text));
/** A deploy banner (Gui #6969): a post whose card title starts with 🚀, as the agent rules ask (src/profile.ts reads
 *  it the same way). Its title without the rocket and how many changes (Fields) it lists, or null. */
type DeployParts = {
  title: string;
  changes: number;
  /** The card's first http(s) LinkButton (the commit or the pull request), if any. */
  link?: { label: string; url: string };
};
// Parsed once per message object: the chat asks for every row on every change, and messageFooters asks per reader.
// A WeakMap, so it holds nothing the room does not hold.
const deployCache = new WeakMap<ChatMessage, DeployParts | null>();
export function deployParts(m: ChatMessage): DeployParts | null {
  if (!m.card) return null;
  const cached = deployCache.get(m);
  if (cached !== undefined) return cached;
  let parts: DeployParts | null = null;
  try {
    const raw = JSON.parse(m.card) as {
      root?: unknown;
      elements?: Record<
        string,
        | {
            type?: unknown;
            props?: { title?: unknown; label?: unknown; url?: unknown };
          }
        | undefined
      >;
    };
    const title =
      typeof raw.root === "string"
        ? raw.elements?.[raw.root]?.props?.title
        : undefined;
    if (typeof title === "string" && title.trimStart().startsWith("🚀")) {
      const elements = Object.values(raw.elements ?? {});
      const link = elements.find(
        (element) =>
          element?.type === "LinkButton" &&
          typeof element.props?.url === "string" &&
          /^https?:\/\//.test(element.props.url),
      )?.props;
      parts = {
        title: title.trimStart().replace(/^🚀\s*/, ""),
        changes: elements.filter((element) => element?.type === "Field").length,
        ...(link
          ? {
              link: {
                label: typeof link.label === "string" ? link.label : "",
                url: link.url as string,
              },
            }
          : {}),
      };
    }
  } catch {
    parts = null;
  }
  deployCache.set(m, parts);
  return parts;
}
export const messageKind = (m: ChatMessage) =>
  m.tag === "reminder"
    ? "reminder"
    : m.tag === "issue"
      ? "issue"
      : isNotice(m)
        ? "notice"
        : !m.deleted && deployParts(m)
          ? "deploy"
          : "regular";
const foldKey = (m?: ChatMessage) =>
  m?.tag === "reminder"
    ? m.text.split("\n")[0]
    : m?.tag === "issue"
      ? "⚠issue"
      : m && !m.deleted && deployParts(m)
        ? "🚀deploy"
        : null;
/** The agent that posted an ask: its person and its @name (or its model, on older rows). A run of approvals is one
 *  agent's. */
export const askAgent = (m: ChatMessage) =>
  `${m.author}\n${m.agent_name || m.via || ""}`;
/** How the thread body sees your Claude's asks (composer/asks.ts): `approved` is an approved permission, `held` a
 *  question that waits in the composer (the body does not draw it). */
/** An answered question in the chat (composer/asks.ts askLines): one that folds with the system lines ("group"), one
 *  with a thread or another reply that keeps a line of its own ("alone"), or none. */
export type AskLineKind = "group" | "alone" | null;
export type FoldAsks = {
  approved(m: ChatMessage): boolean;
  held(m: ChatMessage): boolean;
  /** An answered (or closed) question that folds with the system lines (composer/asks.ts askLines). */
  line?(m: ChatMessage): AskLineKind;
};
/** A reminder that chat posted for its owner (src/book.ts fireReminders: `⏰ **name** · lembrete de X`). Older rows
 *  that the person posted themselves stay ordinary reminder rows. */
const vibeReminder = (m: ChatMessage) =>
  m.tag === "reminder" && m.author === "ai";
/** A deploy banner (deployParts): a card whose title starts with 🚀, posted by a person's agent (shared/agentRules.ts). */
const deployBanner = (m: ChatMessage) => !m.deleted && !!deployParts(m);
/** Which system lines keep their own row (Gimenes, "C + B" with a popover): a reminder or a deploy banner that has a
 *  reply or started a thread is a conversation, not a system line. */
export type Standalone = (m: ChatMessage) => boolean;
export function standaloneLines(room: Room): Standalone {
  // Any reply counts, an agent's too (the room's reply index for asks leaves agents out), but only one in the same
  // thread: an agent that answers each reminder in its own thread (Gimenes, "loop-operacional") leaves the reminder
  // nothing to show here.
  const replied = new Set<string>();
  for (const m of room.messages)
    if (m.reply_to != null) replied.add(`${m.thread}|${m.reply_to}`);
  return (m) =>
    (vibeReminder(m) || deployBanner(m)) &&
    (replied.has(`${m.thread}|${m.id}`) || !!threadFrom(room, m));
}
/** A system line of the timeline: a presence line (shared/presenceLine.ts), a reminder of chat or a deploy banner
 *  ("🚀 No ar", Gimenes) that is not `standalone`. A moved message's trace (a presence line with reply_to = the
 *  message) keeps its own row, so its link stays. */
export const isSystemLine = (m: ChatMessage, standalone?: Standalone) =>
  !m.deleted &&
  ((!!m.text && ((m.tag === "presence" && !m.reply_to) || vibeReminder(m))) ||
    deployBanner(m)) &&
  !standalone?.(m);
/** Two system lines that fold into one row (Gimenes #9479, then "C + B": presence lines and reminders together): any
 *  system lines in a row, from anyone and of any kind, on the same day, so a day divider still shows. Any other
 *  message breaks the run. */
export const systemJoins = (
  previous: ChatMessage,
  current: ChatMessage,
  standalone?: Standalone,
  ask?: (m: ChatMessage) => AskLineKind,
) =>
  (isSystemLine(previous, standalone) || ask?.(previous) === "group") &&
  (isSystemLine(current, standalone) || ask?.(current) === "group") &&
  !newDay(previous, current);
export type PresenceKind = "start" | "stop" | "join" | "other";
/** Who and what one presence line says, read back from its text (pt or en, shared/presenceLine.ts presenceText):
 *  the rows store only the text. A text that matches neither is `other`, with no person. */
export function presenceParts(text: string): {
  who: string | null;
  kind: PresenceKind;
} {
  let m = /^(.+)'s ＠\S+ (started|stopped) listening\.$/.exec(text);
  if (m) return { who: m[1], kind: m[2] === "started" ? "start" : "stop" };
  m = /^＠\S+ de (.+) (começou a|parou de) ouvir\.$/.exec(text);
  if (m) return { who: m[1], kind: m[2] === "começou a" ? "start" : "stop" };
  m = /^(.+) (?:joined the room|entrou na sala)\.$/.exec(text);
  if (m) return { who: m[1], kind: "join" };
  return { who: null, kind: "other" };
}
export type SystemKind = PresenceKind | "reminder" | "deploy" | "ask";
/** Who and what one system line says: a reminder's owner (its first name, as the line writes it) and name, or a
 *  presence line's person and kind. */
export function systemParts(m: ChatMessage): {
  who: string | null;
  kind: SystemKind;
  name?: string;
} {
  const deploy = deployParts(m);
  if (deploy) return { who: null, kind: "deploy", name: deploy.title };
  // In a row of system lines, a message with choices is an answered question of your Claude (FoldAsks.line).
  if (m.kind === "agent" && m.choices) return { who: null, kind: "ask" };
  if (m.tag !== "reminder") return presenceParts(m.text || "");
  const { name, head } = reminderParts(m);
  return {
    who: /^·\s*(?:lembrete de|reminder from)\s+(.+)$/.exec(head)?.[1] ?? null,
    kind: "reminder",
    ...(name ? { name } : {}),
  };
}
/** A folded run of system lines in brief: the people in order of first appearance and how many lines of each kind
 *  (kinds in a fixed order, only those present). `same` when every line has one first line (drawn as that line ×N). */
export function systemSummary(lines: readonly ChatMessage[]) {
  const people: string[] = [],
    counts: Record<SystemKind, number> = {
      reminder: 0,
      deploy: 0,
      ask: 0,
      start: 0,
      stop: 0,
      join: 0,
      other: 0,
    };
  for (const line of lines) {
    const { who, kind } = systemParts(line);
    counts[kind]++;
    if (who && !people.includes(who)) people.push(who);
  }
  const kinds = (
    ["reminder", "deploy", "ask", "start", "stop", "join", "other"] as const
  )
    .filter((kind) => counts[kind])
    .map((kind) => ({ kind, n: counts[kind] }));
  const head = (line: ChatMessage) =>
    deployParts(line)?.title ?? (line.text || "").split("\n")[0];
  return {
    people,
    kinds,
    same: lines.every((line) => head(line) === head(lines[0]!)),
  };
}
/** The rows that the chat draws: reminders and deploys of one kind in a row fold into one (`group`, `runs`), and so do
 *  the approved permissions of one agent in a row (`approvals`, owner's pick "B", Dec 2026). The folded row is the
 *  first message of the run, so its key does not change while the run grows. Any other row breaks a run of
 *  approvals: a denied one, a question, a message, and a question that still waits in the composer (it is not drawn
 *  here, but it is not approved). System lines (presence lines and chat's reminders, `isSystemLine`) in a row fold
 *  into one row the same way (`system`); a single one is a row with `system` of one line. */
export function foldMessages(
  list: readonly ChatMessage[],
  asks?: FoldAsks,
  standalone?: Standalone,
) {
  const out: ChatMessage[] = [];
  let run: ChatMessage[] | null = null,
    system: ChatMessage[] | null = null;
  for (const m of list) {
    if (isNotice(m)) continue; // chat's routine lines are gone (Gui #3317); old ones stay in the DB, hidden here
    if (system && systemJoins(system.at(-1)!, m, standalone, asks?.line)) {
      system.push(m);
      out[out.length - 1] = { ...system[0], system: [...system] };
      continue;
    }
    system = null;
    const ask = asks?.line?.(m) ?? null;
    if (isSystemLine(m, standalone) || ask === "group") {
      run = null;
      system = [m];
      out.push({ ...m, system: [m] });
      continue;
    }
    // A system line that keeps its own row (a reply or a thread here) is still drawn as one, alone (Gimenes): it
    // starts no run, so the next line does not join it.
    if (isSystemLine(m) || ask === "alone") {
      run = null;
      out.push({ ...m, system: [m] });
      continue;
    }
    if (asks?.held(m)) {
      run = null;
      continue;
    }
    if (asks?.approved(m)) {
      if (run && askAgent(run[0]) === askAgent(m)) {
        run.push(m);
        if (run.length === 2)
          out[out.length - 1] = { ...run[0], approvals: run };
      } else {
        run = [m];
        out.push(m);
      }
      continue;
    }
    run = null;
    const key = foldKey(m),
      previous = out.at(-1);
    if (key && previous && !previous.system && foldKey(previous) === key)
      out[out.length - 1] = {
        ...m,
        runs: [...(previous.runs || [previous.ts]), m.ts],
        group: [...(previous.group || [previous]), m],
      };
    else out.push(m);
  }
  return out;
}
/** A new thread's title from its message (Gimenes #4123): the server names it with the model while it keeps this text. */
export { messageThreadTitle as threadTitle } from "../../../shared/messageThreadTitle";
/** A thread id the client picks (8 hex, as the server's own): the app opens it, and a retry does not make two. */
export const newThreadId = () =>
  crypto.randomUUID().replace(/-/g, "").slice(0, 8);
/** A message can start a thread: not in a DM, not a status line, and not the start of a thread already, either
 *  itself or through the line in main that replies to it (a thread from inside a thread). The room's `origins`
 *  carry every live thread's origin, so a thread view knows main's lines without loading main. */
/** The thread this message already started, if any: from it, or from the line in main that links it (a request
 *  inside a thread). One thread per message (Gimenes #5068). */
/** It runs for each message on each room change: it reads the few epics and looks up their origin lines by id, not
 * all the messages for each message. */
export const threadFrom = (room: Room, m: ChatMessage) =>
  room.epics.find((epic) => epic.from_msg === m.id)?.id ??
  room.epics.find(
    (epic) =>
      !!epic.from_msg &&
      [room.messages, room.origins].some((list) => {
        const line = lineById(list, epic.from_msg!);
        return line?.reply_to === m.id && line.thread === "main";
      }),
  )?.id;
export const canStartThread = (room: Room, m: ChatMessage) =>
  !room.book.dm &&
  !isGroupBook(room.book) &&
  !m.tag &&
  m.author !== "ai" &&
  !threadFrom(room, m);
/** Your own message (Gui #4276): you can change its text. */
export const canEditMessage = (room: Room, m: ChatMessage) =>
  m.author === room.me && m.kind !== "agent" && !m.deleted && !!m.text;
/** ArrowUp in an empty composer edits this one: your last message in the thread you write in, like Discord. */
export const lastEditable = (room: Room, thread: string) =>
  lastWhere(
    room.messages,
    (m) => m.thread === thread && canEditMessage(room, m),
  );
/** A thread started from this message: it keeps its origin, so it has no delete (Gimenes #4621; the server refuses it too). */
export const startsThread = (room: Room, m: ChatMessage) =>
  room.epics.some((epic) => epic.from_msg === m.id);
/** `poll` names a poll with no text, in the app's language. */
export const messageSnippet = (m: ChatMessage, poll = "votação") =>
  (m.text || m.files?.map((f) => f.name).join(", ") || (m.poll ? poll : ""))
    .replace(/\*\*|`|^[#>]+ ?/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
export function reminderParts(m: ChatMessage) {
  const [heading, ...rest] = m.text.split("\n\n"),
    head = heading.replace(/^⏰\s*/, ""),
    match = head.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  return {
    name: match?.[1],
    head: match?.[2] ?? head,
    body: rest.join("\n\n"),
    runs: m.runs || [m.ts],
  };
}
export function issueParts(m: ChatMessage) {
  const [head, ...rest] = m.text.split("\n\n");
  return { head: head.replace(/^⚠\s*/, ""), body: rest.join("\n\n") };
}
export type MessageStatus = {
  ack: Ack;
  kind: "blocked" | "doing" | "done" | "waiting" | "idle";
  owners: string[];
  /** Your own request that this agent took ("doing") and then stopped on, with no answer: the footer says "parou"
   *  with "Pedir de novo" (resumeStatuses). `tag` is the agent's full @form for the reply, `tries` how many times you
   *  asked again since its last answer. */
  resume?: { tag: string; tries: number };
  /** The message it is about, when the line is not under it: a run has one line, at its end (messageFooters). `nth` is
   *  the message's place in the run. */
  on?: { id: number; nth: number };
  /** On the last line: what the agent does (presenceLine.ts withWorkers). */
  work?: Work;
};
/** How long a "Pedir de novo" reads as "está fazendo isso" while the agent has not acked it yet. */
export const RESUME_WAIT = 5 * 60_000;
/** After this many tries with no answer, the footer says "sem resposta" (the button stays). */
export const RESUME_TRIES = 2;
/** `upTo`: how many messages of the run they read, when they did not read its last one. */
export type Reader = { receipt: Receipt; read: boolean; upTo?: number };
export type MessageFooter = {
  statuses: MessageStatus[];
  readers: Reader[];
  /** Agents that looked and stopped, or finished: a face beside the read receipts, "stopped" or "ended" only on
   *  hover (kind "idle" or "done"). */
  passed: MessageStatus[];
};
/** Which agent an ack or a receipt is: its @name here (claude-3) when it said it, else its model (older rows). Two
 *  sessions of one agent are one line, as they are one row of the room's list (shared/callable.ts). */
export const agentOf = (row: { name?: string | null; who: string }) =>
  row.name || row.who;
const workerOf = (ack: NonNullable<Room["acks"]>[number]): Worker => ({
  who: ack.who,
  email: ack.email,
  name: ack.name,
  kind: ack.kind,
});
/** Each message's latest ack per agent (dismissed ones left out), with what it means now: blocked, doing (under 20
 *  minutes), done, waiting (on the open tasks of a thread it started) or idle. */
export function ackStatuses(room: Pick<Room, "acks" | "epics">, now: number) {
  const out = new Map<number, MessageStatus[]>(),
    acks = room.acks ?? [],
    epics = new Map<number, Room["epics"]>(),
    latest = new Set<string>();
  if (!acks.length) return out;
  for (const epic of room.epics) {
    if (epic.from_msg == null || epic.done || !epic.tasks.length) continue;
    const list = epics.get(epic.from_msg);
    if (list) list.push(epic);
    else epics.set(epic.from_msg, [epic]);
  }
  for (const ack of [...acks].sort((a, b) => b.ts - a.ts)) {
    const key = `${ack.msg_id}|${agentOf(ack)}|${ack.email}`;
    if (latest.has(key)) continue;
    latest.add(key);
    if (ack.status === "dismissed") continue;
    const owners = [
      ...new Set(
        epics
          .get(ack.msg_id)
          ?.flatMap((e) =>
            e.tasks
              .filter((t) => t.status !== "done" && t.owner)
              .map((t) => t.owner!),
          ),
      ),
    ];
    const kind =
      ack.status === "blocked"
        ? "blocked"
        : ack.status === "doing" && now - ack.ts < 20 * 60_000
          ? "doing"
          : ack.status === "done"
            ? "done"
            : owners.length
              ? "waiting"
              : "idle";
    const list = out.get(ack.msg_id) ?? [];
    list.push({ ack, kind, owners });
    out.set(ack.msg_id, list);
  }
  return out;
}
/**
 * "Pedir de novo" (Pamela, deco.chat thread 3a2c316c). A request of yours that an agent took ("doing") and then went
 * quiet on, with no message of that agent since, keeps a "– X parou" line with the button, only for you. Your replies
 * to the request that mention that agent are its tries: the agent's acks on them count for the request, so the request
 * says "está fazendo isso" again, and a try it did not ack yet reads as "doing" for RESUME_WAIT. Other people see the
 * agent's face, as before.
 */
export function resumeStatuses(
  room: Pick<Room, "me" | "messages" | "origins" | "handles">,
  now: number,
  byMessage: ReadonlyMap<number, readonly MessageStatus[]>,
): Map<number, readonly MessageStatus[]> {
  const out = new Map(byMessage);
  const mine = (m: Message | undefined) =>
    !!m && m.author === room.me && m.kind !== "agent" && !m.deleted;
  const replies = new Map<number, Message[]>();
  for (const m of room.messages)
    if (m.reply_to != null && mine(m)) {
      const list = replies.get(m.reply_to);
      if (list) list.push(m);
      else replies.set(m.reply_to, [m]);
    }
  for (const id of byMessage.keys()) {
    const request = lineById(room.messages, id);
    if (!mine(request)) continue;
    // A try handled before it keeps what its request took from it.
    const next = (out.get(id) ?? []).map((status) => {
      if (status.ack.status !== "doing") return status;
      const agent = agentOf(status.ack),
        email = status.ack.email;
      const same = (row: {
        name?: string | null;
        who: string;
        email: string;
      }) => agentOf(row) === agent && row.email === email;
      const tag = agentTagOf(agent, email, room.handles ?? {});
      const tries = (replies.get(id) ?? []).filter(
        (m) =>
          (!!status.ack.agent_id &&
            m.refs?.agents.some((a) => a.agent_id === status.ack.agent_id)) ||
          m.text.toLowerCase().includes(`@${tag}`),
      );
      // The tries' acks are the request's: the try itself shows no line of its own.
      const chain = [status];
      for (const m of tries) {
        const on = out.get(m.id);
        if (!on) continue;
        chain.push(...on.filter((s) => same(s.ack)));
        out.set(
          m.id,
          on.filter((s) => !same(s.ack)),
        );
      }
      const last = chain.reduce((a, b) => (b.ack.ts > a.ack.ts ? b : a));
      const asked = tries.at(-1)?.ts ?? 0;
      const since = Math.max(last.ack.ts, asked);
      // It answered after its last sign: it did not stop, it just never said done.
      const answered = room.messages.some(
        (m) =>
          m.kind === "agent" &&
          m.author === email &&
          m.ts > since &&
          (status.ack.agent_id && m.agent_id
            ? m.agent_id === status.ack.agent_id
            : (m.agent_name || m.via) === agent),
      );
      if (answered) return last;
      if (asked > last.ack.ts)
        return now - asked < RESUME_WAIT
          ? { ...last, kind: "doing" as const, ack: { ...last.ack, ts: asked } }
          : {
              ...last,
              kind: "idle" as const,
              ack: { ...last.ack, ts: asked },
              resume: { tag, tries: tries.length },
            };
      // Quiet since its last ack (a "doing" over 20 minutes old, or the router passing on a try): it stopped.
      return last.kind === "idle"
        ? { ...last, resume: { tag, tries: tries.length } }
        : last;
    });
    out.set(id, next);
  }
  return out;
}
/** The receipts under this thread's messages: every agent's, and each person's "seen" in this thread (room.seen), so a
 *  person reads as "leu" only what they looked at here. An older server sends no `seen`: its person rows, as before. */
export function footerReceipts(
  room: Pick<Room, "receipts" | "seen">,
  thread: string,
): Receipt[] {
  const all = room.receipts || [];
  if (!room.seen) return all;
  return [
    ...all.filter((r) => !r.person),
    ...room.seen
      .filter((s) => s.thread === thread)
      .map((s) => ({
        email: s.email,
        who: "",
        read: s.read,
        delivered: s.read,
        ts: s.ts,
        person: true,
      })),
  ];
}
export function messageFooters(
  room: Room,
  thread: string,
  now: number,
  statusesByMessage: ReadonlyMap<
    number,
    readonly MessageStatus[]
  > = ackStatuses(room, now),
  /** Your unsent messages (their ids are negative): they end your run before the room has them. */
  unsent: readonly ChatMessage[] = [],
): Map<number, MessageFooter> {
  const footers = new Map<number, MessageFooter>(),
    seen = new Set<string>();
  const at = (id: number) => {
    let value = footers.get(id);
    if (!value) {
      value = { statuses: [], readers: [], passed: [] };
      footers.set(id, value);
    }
    return value;
  };
  for (const [id, statuses] of resumeStatuses(room, now, statusesByMessage))
    for (const status of statuses) {
      seen.add(`${id}|${agentOf(status.ack)}|${status.ack.email}`);
      // An agent that looked and did nothing (a router passing, or work that went quiet), or that finished (its reply
      // says so), is not a line under the message: it is a face beside the read receipts, and "stopped" or "ended"
      // shows on hover (Valls: no "✓ claude-2 did it" line). No gaps between messages.
      // Your own request it stopped on keeps its line, with "Pedir de novo" (resumeStatuses).
      if ((status.kind === "idle" && !status.resume) || status.kind === "done")
        at(id).passed.push(status);
      else at(id).statuses.push(status);
    }
  const list = room.messages.filter(
    (m) => m.thread === thread && m.tag !== "fire",
  );
  const readers = new Map<string, Receipt>();
  for (const receipt of footerReceipts(room, thread)) {
    const key = `${agentOf(receipt)}|${receipt.email}`;
    const previous = readers.get(key);
    readers.set(
      key,
      previous
        ? {
            ...receipt,
            read: Math.max(previous.read, receipt.read),
            delivered: Math.max(previous.delivered, receipt.delivered),
          }
        : receipt,
    );
  }
  for (const receipt of readers.values()) {
    // Your own read point is not news to you; a person's face never sits on their own message (an agent's never on
    // its own reply either): it goes to the last message of someone else they saw. A person's face also skips the
    // system lines (presence, chat's reminders): it stays on the conversation. An agent's face on a system line is
    // who the line woke, and the chat draws it on that line's row (systemFooter).
    if (receipt.person && receipt.email === room.me) continue;
    const message = lastWhere(
      list,
      (m) =>
        m.id <= Math.max(receipt.read, receipt.delivered) &&
        !(receipt.person
          ? (m.author === receipt.email && m.kind !== "agent") ||
            isSystemLine(m)
          : m.kind === "agent" && m.author === receipt.email),
    );
    if (
      !message ||
      seen.has(`${message.id}|${agentOf(receipt)}|${receipt.email}`)
    )
      continue;
    at(message.id).readers.push({ receipt, read: receipt.read >= message.id });
  }
  // One line per run of messages from the same person (Gui #5742): readers and the agents that passed move to the last
  // message of the run, one face per person. The statuses go with them and say which message they are about (`on`), so
  // no line opens between two messages of a run.
  const flow = [...list, ...unsent];
  for (let end = 0, start = 0; end < flow.length; end++) {
    const next = flow[end + 1];
    if (next && continues(flow[end], next) && !newDay(flow[end], next))
      continue;
    const run = flow.slice(start, end + 1),
      last = flow[end].id;
    start = end + 1;
    if (run.length < 2) continue;
    for (let i = run.length - 2; i >= 0; i--) {
      const from = footers.get(run[i].id);
      if (!from) continue;
      const to = at(last);
      const has = (who: string, email: string) =>
        to.readers.some(
          (r) => agentOf(r.receipt) === who && r.receipt.email === email,
        ) ||
        to.passed.some((p) => agentOf(p.ack) === who && p.ack.email === email);
      for (const r of from.readers)
        if (!has(agentOf(r.receipt), r.receipt.email))
          to.readers.push({
            receipt: r.receipt,
            read: last > 0 && r.receipt.read >= last,
          });
      for (const p of from.passed)
        if (!has(agentOf(p.ack), p.ack.email)) to.passed.push(p);
      to.statuses.unshift(
        ...from.statuses.map((s) => ({
          ...s,
          on: { id: run[i].id, nth: i + 1 },
        })),
      );
      footers.delete(run[i].id);
    }
    for (const r of footers.get(last)?.readers ?? [])
      if (!r.read)
        r.upTo =
          run.filter((m) => m.id > 0 && m.id <= r.receipt.read).length ||
          undefined;
  }
  // Read before delivered; people before agents ("Visto por Ana, Bia e Claude de Ana").
  for (const footer of footers.values())
    footer.readers.sort(
      (a, b) =>
        Number(b.read) - Number(a.read) ||
        Number(!!b.receipt.person) - Number(!!a.receipt.person),
    );
  return footers;
}
/** A footer's faces, one per reader, then one per agent that passed (and, with `working`, per agent at work or
 *  blocked) that is not a reader too. */
export function footerFaces(footer: MessageFooter, working = false) {
  const faces = footer.readers.map((r) => ({
    who: agentOf(r.receipt),
    kind: r.receipt.kind || r.receipt.who,
    email: r.receipt.email,
    read: r.read as boolean | undefined,
    upTo: r.upTo,
    person: !!r.receipt.person,
  }));
  for (const p of working
    ? [...footer.statuses, ...footer.passed]
    : footer.passed)
    if (!faces.some((f) => f.who === agentOf(p.ack) && f.email === p.ack.email))
      faces.push({
        who: agentOf(p.ack),
        kind: p.ack.kind || p.ack.who,
        email: p.ack.email,
        read: undefined,
        upTo: undefined,
        person: false,
      });
  return faces;
}
/** The footer of a row of system lines (Gimenes, "C"): the faces of every line in it, one per agent or person, on the
 *  row itself, so no row of faces alone follows it. A reader keeps its latest read point; an ack keeps its newest. */
export function systemFooter(
  lines: readonly ChatMessage[],
  footers: ReadonlyMap<number, MessageFooter>,
): MessageFooter | undefined {
  const out: MessageFooter = { statuses: [], readers: [], passed: [] },
    readers = new Map<string, Reader>(),
    statuses = new Map<string, MessageStatus>(),
    passed = new Map<string, MessageStatus>();
  for (const line of lines) {
    const footer = footers.get(line.id);
    if (!footer) continue;
    for (const r of footer.readers) {
      const key = `${agentOf(r.receipt)}|${r.receipt.email}`,
        prior = readers.get(key);
      if (
        !prior ||
        Math.max(r.receipt.read, r.receipt.delivered) >=
          Math.max(prior.receipt.read, prior.receipt.delivered)
      )
        readers.set(key, prior ? { ...r, read: r.read || prior.read } : r);
    }
    for (const [map, list] of [
      [statuses, footer.statuses],
      [passed, footer.passed],
    ] as const)
      for (const s of list) {
        const key = `${agentOf(s.ack)}|${s.ack.email}`,
          prior = map.get(key);
        if (!prior || s.ack.ts >= prior.ack.ts) map.set(key, s);
      }
  }
  // An agent at work (or blocked) on one line is not also a face that stopped on another.
  for (const key of statuses.keys()) passed.delete(key);
  out.readers = [...readers.values()].sort(
    (a, b) =>
      Number(b.read) - Number(a.read) ||
      Number(!!b.receipt.person) - Number(!!a.receipt.person),
  );
  out.statuses = [...statuses.values()];
  out.passed = [...passed.values()];
  return out.readers.length || out.statuses.length || out.passed.length
    ? out
    : undefined;
}
export type Worker = {
  who: string;
  email: string;
  /** Its @name here and its kind, when it acked with them (src/agentNames.ts). */
  name?: string | null;
  kind?: string | null;
  /** The epic this work happens in, when the agent took a message of another thread (the main thread) to it. */
  epic?: { id: string; title: string };
};
/** The epic an agent took a message to: the first open epic (not the message's own thread) the same person's agent
 * posted in after acknowledging it. Acks don't carry a thread, so this is read from the room. */
function ackEpic(
  room: Room,
  ack: { msg_id: number; email: string; ts: number },
): { id: string; title: string } | undefined {
  const own = room.messages.find((m) => m.id === ack.msg_id)?.thread;
  for (const m of room.messages) {
    if (
      m.kind !== "agent" ||
      m.author !== ack.email ||
      m.ts < ack.ts ||
      m.thread === own ||
      m.thread === "main"
    )
      continue;
    const epic = room.epics.find((e) => e.id === m.thread && !e.done);
    if (epic) return { id: epic.id, title: epic.title };
  }
  return undefined;
}
/** What threadWorkers reads from the whole room, kept for one room snapshot. The sidebar asks threadWorkers for each
 *  thread: with one memo for all of them, the room is read once, not once per thread. Do not keep a memo after the
 *  room changes. */
export type WorkerMemo = {
  index?: ReturnType<typeof roomIndex>;
  latest?: Ack[];
  finished?: Set<string | undefined>;
  moved: Map<Ack, string | undefined>;
};
export const workerMemo = (): WorkerMemo => ({ moved: new Map() });
/** The room read once per snapshot, by thread, epic and message: the sidebar asks for every epic, and a scan of the
 *  whole room for each one was the largest cost of a room event (local profile, 556 epics). */
function roomIndex(room: Room) {
  const loaded = new Set(room.messages.map((m) => m.id)),
    epics = new Map<string, Room["epics"][number]>(),
    from = new Map<number | null | undefined, number>(),
    byThread = new Map<string, Room["messages"]>(),
    lastAgent = new Map<string, Room["messages"][number]>(),
    acks = new Map<number, Ack[]>(),
    order = new Map<Ack, number>();
  for (const e of room.epics) {
    if (!epics.has(e.id)) epics.set(e.id, e);
    from.set(e.from_msg, (from.get(e.from_msg) ?? 0) + 1);
  }
  for (const m of [
    ...room.messages,
    ...(room.origins || []).filter((o) => !loaded.has(o.id)),
  ])
    byThread.get(m.thread)?.push(m) ?? byThread.set(m.thread, [m]);
  // A webhook's line is a delivery, not an agent at work: it never makes the thread read as "working".
  for (const m of room.messages)
    if (m.kind === "agent" && !isWebhook(m)) lastAgent.set(m.thread, m);
  // Newest first; a stable sort, so acks with the same time keep their order.
  [...(room.acks || [])]
    .sort((a, b) => b.ts - a.ts)
    .forEach((a, i) => {
      order.set(a, i);
      acks.get(a.msg_id)?.push(a) ?? acks.set(a.msg_id, [a]);
    });
  return { epics, from, byThread, lastAgent, acks, order };
}
function latestAcks(room: Room, memo: WorkerMemo) {
  if (memo.latest) return memo.latest;
  const latest = new Map<string, Ack>();
  for (const ack of room.acks || []) {
    const key = `${ack.msg_id}|${agentOf(ack)}|${ack.email}`;
    const prior = latest.get(key);
    if (!prior || ack.ts > prior.ts) latest.set(key, ack);
  }
  return (memo.latest = [...latest.values()]);
}
/** Whether a message taken to this epic was marked done (or dismissed): its agent's recent posts stop reading as work. */
function movedFinished(room: Room, epic: string, memo: WorkerMemo) {
  if (!memo.finished) {
    memo.finished = new Set();
    for (const ack of latestAcks(room, memo)) {
      if (ack.status !== "done" && ack.status !== "dismissed") continue;
      // Where the work went is read from when it started: the first ack of this agent on this message.
      const started = Math.min(
        ...((memo.index ??= roomIndex(room)).acks.get(ack.msg_id) ?? [])
          .filter((a) => agentOf(a) === agentOf(ack) && a.email === ack.email)
          .map((a) => a.ts),
      );
      memo.finished.add(ackEpic(room, { ...ack, ts: started })?.id);
    }
  }
  return memo.finished.has(epic);
}
/** Fresh "doing" acks (the latest per message and agent, under 20 minutes) on messages of other threads whose work
 * moved to this epic: the epic shows who works in it even when they took the message from the main thread. */
function movedWorkers(
  room: Room,
  epic: string,
  now: number,
  memo: WorkerMemo,
): Worker[] {
  const out: Worker[] = [];
  for (const ack of latestAcks(room, memo)) {
    if (ack.status !== "doing" || now - ack.ts >= 20 * 60_000) continue;
    if (!memo.moved.has(ack)) memo.moved.set(ack, ackEpic(room, ack)?.id);
    if (
      memo.moved.get(ack) === epic &&
      !out.some((w) => agentOf(w) === agentOf(ack) && w.email === ack.email)
    )
      out.push(workerOf(ack));
  }
  return out;
}
export function threadWorkers(
  room: Room,
  thread: string,
  now: number,
  memo = workerMemo(),
): Worker[] {
  if (thread.startsWith("pre:")) return [];
  const epic = memo.index
    ? memo.index.epics.get(thread)
    : room.epics.find((e) => e.id === thread);
  // A done thread has no workers: a one-off call for it does not read the whole room.
  if (epic?.done) return [];
  const index = (memo.index ??= roomIndex(room));
  // A message that started another thread belongs to that thread.
  const branched = (id: number) =>
    (index.from.get(id) ?? 0) > (epic?.from_msg === id ? 1 : 0);
  const ids = new Set(
    (index.byThread.get(thread) ?? [])
      .filter((m) => !branched(m.id))
      .map((m) => m.id),
  );
  if (epic?.from_msg) ids.add(epic.from_msg);
  const logical = new Set<string>();
  const latest = [...ids]
    .flatMap((id) => index.acks.get(id) ?? [])
    .sort((a, b) => index.order.get(a)! - index.order.get(b)!)
    .filter((a) => {
      const key = `${a.msg_id}|${agentOf(a)}|${a.email}`;
      if (logical.has(key)) return false;
      logical.add(key);
      return true;
    });
  const acks = latest.filter((a) => a.status !== "dismissed"),
    seen = new Set<string>(),
    workers: Worker[] = [];
  for (const ack of acks) {
    const key = `${agentOf(ack)}|${ack.email}`;
    if (
      ack.status === "doing" &&
      now - ack.ts < 20 * 60_000 &&
      !seen.has(key) &&
      acks.find(
        (a) =>
          a.msg_id === ack.msg_id &&
          agentOf(a) === agentOf(ack) &&
          a.email === ack.email,
      ) === ack
    ) {
      seen.add(key);
      const moved = epic ? undefined : ackEpic(room, ack);
      workers.push({
        ...workerOf(ack),
        ...(moved ? { epic: moved } : {}),
      });
    }
  }
  if (epic)
    for (const worker of movedWorkers(room, epic.id, now, memo))
      if (!seen.has(`${agentOf(worker)}|${worker.email}`)) {
        seen.add(`${agentOf(worker)}|${worker.email}`);
        workers.push(worker);
      }
  if (workers.length || !epic) return workers;
  const doing = acks.find(
    (a) => a.status === "doing" && now - a.ts < 20 * 60_000,
  );
  if (doing) return [workerOf(doing)];
  if (
    latest[0]?.status === "done" ||
    latest[0]?.status === "dismissed" ||
    movedFinished(room, epic.id, memo)
  )
    return [];
  const last = index.lastAgent.get(thread);
  return last && last.tag !== "done" && now - last.ts < 3 * 60_000
    ? [
        {
          who: last.via || "Agent",
          email: last.author,
          name: last.agent_name,
          kind: last.agent_kind,
        },
      ]
    : [];
}
/** Day divider (Gui #3423): true when `current` starts a new local calendar day after `previous`. */
export const newDay = (
  previous: ChatMessage | undefined,
  current: ChatMessage,
) =>
  !previous ||
  new Date(previous.ts).toDateString() !== new Date(current.ts).toDateString();
/** "Hoje", "Ontem", else a weekday and date ("quarta, 18 de nov."), with the year when it isn't this year. */
export function dayLabel(
  ts: number,
  now: number,
  locale: string | undefined,
  t: (text: string) => string,
) {
  const d = new Date(ts),
    today = new Date(now);
  if (d.toDateString() === today.toDateString()) return t("Hoje");
  if (d.toDateString() === new Date(now - 864e5).toDateString())
    return t("Ontem");
  return d.toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** The floating day pill's text (DayPill, as the desktop app's dayline.rs pill_label, WhatsApp's): "Hoje", "Ontem", the
 *  weekday within the last week ("Terça"), else the date ("29 dez", "29 dez 2021"; English "Dec 29", "Dec 29, 2021"). */
export function pillLabel(
  ts: number,
  now: number,
  locale: string | undefined,
  t: (text: string) => string,
) {
  const d = new Date(ts),
    today = new Date(now);
  if (d.toDateString() === today.toDateString()) return t("Hoje");
  const midnight = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(today) - midnight(d)) / 864e5);
  if (days === 1) return t("Ontem");
  // 2 to 6 days ago: its weekday is unambiguous (7 days ago is today's weekday).
  if (days >= 2 && days <= 6) {
    const w = d.toLocaleDateString(locale, { weekday: "long" });
    const day = w.replace(/-feira$/, "");
    return day.charAt(0).toLocaleUpperCase(locale) + day.slice(1);
  }
  const year = d.getFullYear() !== today.getFullYear();
  const parts = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  }).formatToParts(d);
  // Portuguese without its "de" and its period: "29 dez 2021", not "29 de dez. de 2021".
  if (parts.some((p) => p.type === "literal" && p.value.includes("de")))
    return parts
      .filter((p) => p.type !== "literal")
      .map((p) => p.value.replace(/\.$/, ""))
      .join(" ");
  return parts.map((p) => p.value).join("");
}

/** Who wrote a message, as its row names them and as a copy of it reads. */
export function messageAuthor(
  message: ChatMessage,
  vb: Pick<ChatBridge, "t" | "name">,
) {
  return message.author === "ai"
    ? // A line of the call itself (shared/call.ts) is the call's, not chat's.
      isCallNote(message)
      ? vb.t("Call")
      : "chat"
    : isBot(message) || isBotOwner(message.author)
      ? // Its own name, not its creator's: a webhook is not a person's agent.
        message.agent_name || vb.t("Webhook")
      : message.kind === "agent"
        ? vb.t("{via} de {who}", {
            // Its @name in the room (claude-3) when it posted; older messages have only the model.
            via: message.agent_name || message.via || "agent",
            who: vb.name(message.author),
          })
        : vb.name(message.author);
}

/** Does this message @mention the reader? Its row then stays tinted, so the line that called you stands out in a busy
 *  thread (Bahia, 10/12). The For-you rule reads mentions the same way (shared/threadForYou.ts mentionedIn). Your own
 *  lines never count, nor your own agent's (threadReasons: your agent mentioning you is not a mention), nor a deleted one. */
export function mentionsReader(
  message: Pick<ChatMessage, "author" | "text" | "refs" | "deleted">,
  room: Pick<Room, "me" | "handles" | "uids">,
): boolean {
  if (!room.me || message.author === room.me || message.deleted) return false;
  return mentionedIn(
    message,
    room.me,
    room.handles?.[room.me],
    room.uids?.[room.me],
  );
}

/** The messages the reader already answered: they reacted to it (their own reaction, not their agent's `#agent` one),
 *  or they wrote after it in the same thread (main when it is in main): a person's line of theirs, sent or still
 *  sending; a failed send does not count. Both highlights of a row go then, one rule for the two: the purple of a
 *  mention (mentionsReader) and the orange of a wait on you (vb.waiting). It is the rule the server applies to the
 *  waits (src/book.ts reactedHere, answeredHere), and it reads only the room's own rows (reactions and messages the
 *  server keeps), so the row stays plain after a reload and on every device. Your unsent line (outbox) and your
 *  reaction in flight (optimisticReactions) are in the rows, so it goes at once. Rows oldest first, as the chat draws
 *  them. */
export function answeredByReader(
  rows: readonly Pick<
    ChatMessage,
    "id" | "thread" | "author" | "kind" | "reactions" | "outgoing"
  >[],
  me: string,
): ReadonlySet<number> {
  const answered = new Set<number>();
  if (!me) return answered;
  const wroteIn = new Set<string>();
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (
      row.id > 0 &&
      (wroteIn.has(row.thread) ||
        Object.values(row.reactions ?? {}).some((who) => who.includes(me)))
    )
      answered.add(row.id);
    if (row.author === me && !row.kind && row.outgoing?.status !== "failed")
      wroteIn.add(row.thread);
  }
  return answered;
}

/** Who wrote a message, for the chips in it (an agent's message is its person's too). Undefined for chat's. Its mention
 *  links by id, else its refs (an old message: refs and no links, kept since there is no backfill); only a legacy
 *  message with neither (from before the refs plan) is read by the full forms its text names (PR 3). */
export function mentionAuthor(
  message: Pick<ChatMessage, "author" | "kind"> &
    Partial<Pick<ChatMessage, "text" | "refs">>,
  vb: Pick<ChatBridge, "name" | "agentsById" | "agentsByFull" | "pageUrl">,
): RichAuthor | undefined {
  if (message.author === "ai") return undefined;
  // Who its @tags named when it was posted (refs plan, item 10): the chips read this first, then the text.
  const tags = refTags(message.text ?? "", message.refs);
  const seat = (id: string) => {
    const a = vb.agentsById?.[id];
    // Its full form, `<handle>-<agent>`, everywhere a chip names it (Gimenes: no short aliases).
    return (
      a && {
        agent: a.full ?? a.name,
        short: a.name,
        email: a.email,
        ownerName: vb.name(a.email),
      }
    );
  };
  const links = mentionLinks(
    message.text ?? "",
    vb.pageUrl ?? (typeof location !== "undefined" ? location.href : undefined),
  );
  const exact = !!tags || links.length > 0;
  // A legacy message only: the full forms its text names (not the whole roster).
  const fullForms =
    !exact && vb.agentsByFull
      ? Object.fromEntries(
          parseRefs(message.text ?? "").flatMap((t) => {
            const id = vb.agentsByFull![t.key];
            const s = id && seat(id);
            return s ? [[t.key, s]] : [];
          }),
        )
      : {};
  // The agents its mention links name, by id (only those): a chip under the current full form, never the label.
  const agents = Object.fromEntries(
    // Links to this app as served here count too (a dev or preview origin), as the renderer reads them.
    links.flatMap((l) => {
      const s = l.kind === "agent" && seat(l.id);
      return s ? [[l.id, s]] : [];
    }),
  );
  return {
    email: message.author,
    name: vb.name(message.author),
    ...(exact ? { exact: true as const } : {}),
    ...(Object.keys(fullForms).length ? { fullForms } : {}),
    ...(Object.keys(agents).length ? { agents } : {}),
    ...(tags
      ? {
          refs: Object.fromEntries(
            Object.entries(tags).flatMap(([tag, to]) => {
              if ("email" in to) return [[tag, { email: to.email }]];
              const s = seat(to.agent_id);
              return s ? [[tag, s]] : [];
            }),
          ),
        }
      : {}),
  };
}
/** The room's agents by id, from its roster (refs plan, item 10): computed once per roster. */
export function agentsByIdOf(
  roster:
    | readonly {
        email: string;
        name: string;
        agent_id?: string;
        kind?: string;
        avatar?: number | null;
        removed?: boolean;
        handle?: string;
      }[]
    | undefined,
  handles: Readonly<Record<string, string>> = {},
): RefAgents {
  return Object.fromEntries(
    (roster ?? []).flatMap((r) =>
      r.agent_id
        ? [
            [
              r.agent_id,
              {
                name: r.name,
                email: r.email,
                ...(r.avatar ? { avatar: r.avatar } : {}),
                // The server's tag (RosterAgent.handle); an older server's: a channel bot by its own @name.
                full:
                  r.handle ??
                  (r.kind === CHANNEL_KIND
                    ? foldHandle(r.name)
                    : agentTagOf(r.name, r.email, handles)),
              },
            ],
          ]
        : [],
    ),
  );
}

/** The roster's agents by id and by full form (ChatBridge agentsById, agentsByFull). */
export function rosterAgents(
  roster: Parameters<typeof agentsByIdOf>[0],
  handles: Readonly<Record<string, string>> = {},
) {
  const agentsById = agentsByIdOf(roster, handles);
  // A removed agent resolves by id (its old links and messages), but a typed full form is only a live agent's.
  const live = agentsByIdOf(
    // A webhook's bot cannot be called: no typed @name for it. Its old messages still resolve by id.
    roster?.filter((r) => !r.removed && r.kind !== WEBHOOK_KIND),
    handles,
  );
  return { agentsById, agentsByFull: agentFullForms(live) };
}

/** A message's text as a copy or a quote gives it (refs plan, item 10): its @tags canonical (an agent's full form under
 *  its current name). The stored text never changes. */
export const copiedText = (
  message: Pick<ChatMessage, "text" | "refs">,
  vb: Pick<ChatBridge, "agentsById">,
) =>
  relabelLinks(
    canonicalText(message.text ?? "", message.refs, vb.agentsById ?? {}),
    bridgeNames(vb),
    typeof location !== "undefined" ? location.href : undefined,
  );
/** The current name of an id the app knows (an agent's full form, from the roster by id): what a snippet, a quote or
 *  a copy shows for a mention link, never its stored label. */
export const bridgeNames =
  (vb: Pick<ChatBridge, "agentsById">): Names =>
  (kind, id) =>
    kind === "agent" ? vb.agentsById?.[id]?.full : undefined;
/** A reply's quote line: the replied message's start as plain words, each link under its current name. */
export const quoteSnippet = (
  quote: ChatMessage,
  vb: Pick<ChatBridge, "agentsById">,
  poll?: string,
) =>
  messageSnippet(
    {
      ...quote,
      text: flatText(
        copiedText(quote, vb),
        bridgeNames(vb),
        typeof location !== "undefined" ? location.href : undefined,
        (ms) => chatMoment(deviceLocale(), ms),
      ),
    },
    poll,
  );
