import type { Ack, Room } from "../../../shared/room";
import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
import type { RichAuthor } from "../rich-text/types";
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
  current.ts - previous.ts < 5 * 60_000 &&
  !previous.poll &&
  !current.poll;
export const isNotice = (m: ChatMessage) =>
  m.author === "ai" &&
  (m.tag === "notice" ||
    m.tag === "done" ||
    /^↩ (Reabri|I reopened)/.test(m.text));
/** A deploy banner (Gui #6969): a post whose card title starts with 🚀, as the agent rules ask (src/profile.ts reads
 *  it the same way). Its title without the rocket and how many changes (Fields) it lists, or null. */
export function deployParts(m: ChatMessage) {
  if (!m.card) return null;
  try {
    const raw = JSON.parse(m.card) as {
      root?: unknown;
      elements?: Record<
        string,
        { type?: unknown; props?: { title?: unknown } } | undefined
      >;
    };
    const title =
      typeof raw.root === "string"
        ? raw.elements?.[raw.root]?.props?.title
        : undefined;
    if (typeof title !== "string" || !title.trimStart().startsWith("🚀"))
      return null;
    return {
      title: title.trimStart().replace(/^🚀\s*/, ""),
      changes: Object.values(raw.elements ?? {}).filter(
        (element) => element?.type === "Field",
      ).length,
    };
  } catch {
    return null;
  }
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
export function foldMessages(list: readonly ChatMessage[]) {
  const out: ChatMessage[] = [];
  for (const m of list) {
    if (isNotice(m)) continue; // @vibe's routine lines are gone (Gui #3317); old ones stay in the DB, hidden here
    const key = foldKey(m),
      previous = out.at(-1);
    if (key && previous && foldKey(previous) === key)
      out[out.length - 1] = {
        ...m,
        runs: [...(previous.runs || [previous.ts]), m.ts],
        group: [...(previous.group || [previous]), m],
      };
    else out.push(m);
  }
  return out;
}
/** A new thread's title from its message (Gimenes #4123): the first line, no Markdown, at most 60 characters,
 *  cut at a word. */
export function threadTitle(text: string) {
  const line = (text.split("\n").find((part) => part.trim()) ?? "")
    .replace(/\*\*|`|^[#>]+ ?|\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${(space > 30 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
/** A thread id the client picks (8 hex, as the server's own): the app opens it, and a retry does not make two. */
export const newThreadId = () =>
  crypto.randomUUID().replace(/-/g, "").slice(0, 8);
/** A message can start a thread: not in a DM, not a status line, and not the start of a thread already, either
 *  itself or through the line in main that replies to it (a thread from inside a thread). The room's `origins`
 *  carry every live thread's origin, so a thread view knows main's lines without loading main. */
/** The thread this message already started, if any: from it, or from the line in main that links it (a request
 *  inside a thread). One thread per message (Gimenes #5068). */
export const threadFrom = (room: Room, m: ChatMessage) => {
  const direct = room.epics.find((epic) => epic.from_msg === m.id);
  if (direct) return direct.id;
  const lines = new Set(
    [...room.messages, ...(room.origins ?? [])]
      .filter((line) => line.reply_to === m.id && line.thread === "main")
      .map((line) => line.id),
  );
  return room.epics.find((epic) => epic.from_msg && lines.has(epic.from_msg))
    ?.id;
};
export const canStartThread = (room: Room, m: ChatMessage) =>
  !room.book.dm && !m.tag && m.author !== "ai" && !threadFrom(room, m);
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
};
export type Reader = { receipt: Receipt; read: boolean };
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
/** How many faces a footer's stack draws (MessageFooter): each reader, then each agent that passed and is not
 *  already a reader. */
export const footerFaceCount = (footer: MessageFooter) =>
  footer.readers.length +
  footer.passed.filter(
    (p) =>
      !footer.readers.some(
        (r) =>
          agentOf(r.receipt) === agentOf(p.ack) &&
          r.receipt.email === p.ack.email,
      ),
  ).length;
/** The right gutter a message keeps for its faces when they sit beside its text (Message.svelte): the stack's width
 *  (the button's 4px each side, 20px for the first face, 14px for each next one or "+N", 13px for the ✓) and 12px
 *  between it and the text, rounded up to the 4px scale. Desktop shows three faces and "+N"; a phone, one and "+N".
 *  Classes, not a style: the style policy has no inline styles. */
const GUTTER: Record<number, { md: string; phone: string }> = {
  40: {
    md: "md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-10",
    phone: "max-md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-10",
  },
  56: {
    md: "md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-14",
    phone: "max-md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-14",
  },
  68: {
    md: "md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-17",
    phone: "max-md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-17",
  },
  84: {
    md: "md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-21",
    phone: "max-md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-21",
  },
  96: {
    md: "md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-24",
    phone: "max-md:[&>[data-rich-content]:has(+[data-faces-only])]:pr-24",
  },
};
const gutterWidth = (shown: number, check: boolean) =>
  Math.ceil((8 + 20 + 14 * (shown - 1) + (check ? 13 : 0) + 12) / 4) * 4;
export function facesGutter(footer: MessageFooter): string {
  const n = footerFaceCount(footer);
  if (!n) return "";
  const check = footer.readers.length > 0;
  const md = gutterWidth(Math.min(n, 3) + (n > 3 ? 1 : 0), check);
  const phone = gutterWidth(1 + (n > 1 ? 1 : 0), check);
  return `${GUTTER[md].md} ${GUTTER[phone].phone}`;
}
const workerOf = (ack: NonNullable<Room["acks"]>[number]): Worker => ({
  who: ack.who,
  email: ack.email,
  name: ack.name,
  kind: ack.kind,
});
export function messageFooters(
  room: Room,
  thread: string,
  now: number,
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
  const latest = new Set<string>();
  for (const ack of [...(room.acks || [])].sort((a, b) => b.ts - a.ts)) {
    const key = `${ack.msg_id}|${agentOf(ack)}|${ack.email}`;
    if (latest.has(key)) continue;
    latest.add(key);
    if (ack.status === "dismissed") continue;
    const owners = [
      ...new Set(
        room.epics
          .filter((e) => e.from_msg === ack.msg_id && !e.done)
          .flatMap((e) =>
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
    seen.add(key);
    // An agent that looked and did nothing (a router passing, or work that went quiet), or that finished (its reply
    // says so), is not a line under the message: it is a face beside the read receipts, and "stopped" or "ended"
    // shows on hover (Valls: no "✓ claude-2 did it" line). No gaps between messages.
    if (kind === "idle" || kind === "done")
      at(ack.msg_id).passed.push({ ack, kind, owners });
    else at(ack.msg_id).statuses.push({ ack, kind, owners });
  }
  const list = room.messages.filter(
    (m) => m.thread === thread && m.tag !== "fire",
  );
  const readers = new Map<string, Receipt>();
  for (const receipt of room.receipts || []) {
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
    // its own reply either): it goes to the last message of someone else they saw.
    if (receipt.person && receipt.email === room.me) continue;
    const message = lastWhere(
      list,
      (m) =>
        m.id <= Math.max(receipt.read, receipt.delivered) &&
        !(receipt.person
          ? m.author === receipt.email && m.kind !== "agent"
          : m.kind === "agent" && m.author === receipt.email),
    );
    if (
      !message ||
      seen.has(`${message.id}|${agentOf(receipt)}|${receipt.email}`)
    )
      continue;
    at(message.id).readers.push({ receipt, read: receipt.read >= message.id });
  }
  // One "seen" per run of messages from the same person (Gui #5742): readers and the agents that passed move to the
  // last message of the run, one face per person. Statuses (blocked, doing, waiting) stay on the message they are about.
  for (let i = 0; i < list.length - 1; i++) {
    const from = footers.get(list[i].id);
    if (!from || !continues(list[i], list[i + 1])) continue;
    const to = at(list[i + 1].id),
      last = list[i + 1].id;
    const has = (who: string, email: string) =>
      to.readers.some(
        (r) => agentOf(r.receipt) === who && r.receipt.email === email,
      ) ||
      to.passed.some((p) => agentOf(p.ack) === who && p.ack.email === email);
    for (const r of from.readers)
      if (!has(agentOf(r.receipt), r.receipt.email))
        to.readers.push({ receipt: r.receipt, read: r.receipt.read >= last });
    for (const p of from.passed)
      if (!has(agentOf(p.ack), p.ack.email)) to.passed.push(p);
    from.readers = [];
    from.passed = [];
    if (!from.statuses.length) footers.delete(list[i].id);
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
/** Fresh "doing" acks (the latest per message and agent, under 20 minutes) on messages of other threads whose work
 * moved to this epic: the epic shows who works in it even when they took the message from the main thread. */
function latestAcks(room: Room) {
  const latest = new Map<string, NonNullable<Room["acks"]>[number]>();
  for (const ack of room.acks || []) {
    const key = `${ack.msg_id}|${agentOf(ack)}|${ack.email}`;
    const prior = latest.get(key);
    if (!prior || ack.ts > prior.ts) latest.set(key, ack);
  }
  return [...latest.values()];
}
/** Whether a message taken to this epic was marked done (or dismissed): its agent's recent posts stop reading as work. */
function movedFinished(room: Room, epic: string) {
  return latestAcks(room).some((ack) => {
    if (ack.status !== "done" && ack.status !== "dismissed") return false;
    // Where the work went is read from when it started: the first ack of this agent on this message.
    const started = Math.min(
      ...(room.acks || [])
        .filter(
          (a) =>
            a.msg_id === ack.msg_id &&
            agentOf(a) === agentOf(ack) &&
            a.email === ack.email,
        )
        .map((a) => a.ts),
    );
    return ackEpic(room, { ...ack, ts: started })?.id === epic;
  });
}
function movedWorkers(room: Room, epic: string, now: number): Worker[] {
  const out: Worker[] = [];
  for (const ack of latestAcks(room))
    if (
      ack.status === "doing" &&
      now - ack.ts < 20 * 60_000 &&
      ackEpic(room, ack)?.id === epic &&
      !out.some((w) => agentOf(w) === agentOf(ack) && w.email === ack.email)
    )
      out.push(workerOf(ack));
  return out;
}
export function threadWorkers(
  room: Room,
  thread: string,
  now: number,
): Worker[] {
  if (thread.startsWith("pre:")) return [];
  const epic = room.epics.find((e) => e.id === thread);
  if (epic?.done) return [];
  const messages = [
    ...room.messages,
    ...(room.origins || []).filter(
      (o) => !room.messages.some((m) => m.id === o.id),
    ),
  ];
  const branched = new Set(
    room.epics.filter((e) => e.id !== epic?.id).map((e) => e.from_msg),
  );
  const ids = new Set(
    messages
      .filter((m) => m.thread === thread && !branched.has(m.id))
      .map((m) => m.id),
  );
  if (epic?.from_msg) ids.add(epic.from_msg);
  const logical = new Set<string>();
  const latest = [...(room.acks || [])]
    .filter((a) => ids.has(a.msg_id))
    .sort((a, b) => b.ts - a.ts)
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
    for (const worker of movedWorkers(room, epic.id, now))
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
    movedFinished(room, epic.id)
  )
    return [];
  const last = lastWhere(
    room.messages,
    (m) => m.thread === thread && m.kind === "agent",
  );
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

/** Who wrote a message, as its row names them and as a copy of it reads. */
export function messageAuthor(
  message: ChatMessage,
  vb: Pick<ChatBridge, "t" | "name">,
) {
  return message.author === "ai"
    ? "@vibe"
    : message.kind === "agent"
      ? vb.t("{via} de {who}", {
          // Its @name in the room (claude-3) when it posted; older messages have only the model.
          via: message.agent_name || message.via || "agent",
          who: vb.name(message.author),
        })
      : vb.name(message.author);
}

/** Who wrote a person's message, for the chips of their agents in it (`@claude` is their own claude,
 *  src/agentNames.ts). Undefined for @vibe's and an agent's messages. */
export function mentionAuthor(
  message: Pick<ChatMessage, "author" | "kind">,
  vb: Pick<ChatBridge, "name" | "agentNames">,
): RichAuthor | undefined {
  if (message.author === "ai" || message.kind === "agent") return undefined;
  return {
    email: message.author,
    name: vb.name(message.author),
    agents: vb.agentNames?.[message.author],
  };
}

/** email → the @names of that person's agents that this room knows: the agents in its presence (each with its name
 *  here), your callable names, and the names that agents signed their messages with (agent_name). */
export function roomAgentNames(
  messages: readonly Pick<ChatMessage, "author" | "kind" | "agent_name">[],
  agents: readonly { email: string; name?: string | null }[] = [],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (email: string, name: string | null | undefined) => {
    if (!email || !name) return;
    const names = (out[email] ??= []);
    if (!names.includes(name)) names.push(name);
  };
  for (const agent of agents) add(agent.email, agent.name);
  for (const message of messages)
    if (message.kind === "agent") add(message.author, message.agent_name);
  return out;
}
