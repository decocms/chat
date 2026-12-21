// Broadcasts ("Comunicados"): one message from a person to a group, where each recipient gets their own thread in
// the DM with the sender, with one task they own. Replies stay private (it is a DM), and the sender follows who did
// it from a D1 index (src/broadcasts.ts). This file holds the pure rules that the Worker, the Book and the clients
// share. Browser-safe: no Worker types.

/** The most people one broadcast reaches (the same cap as the people of /api/me). */
export const BROADCAST_MAX_PEOPLE = 200;
/** The most broadcasts one sender makes in 24 hours. */
export const BROADCAST_DAY_MAX = 10;
export const BROADCAST_DAY_MS = 24 * 60 * 60 * 1000;
/** "Lembrar pendentes": at most once in this time, per broadcast. */
export const BROADCAST_NUDGE_MS = 24 * 60 * 60 * 1000;
/** Up to this many recipients, each reply alerts the sender as any DM line does. Above it, the replies are grouped
 *  in the broadcast's thread in the sender's smart Inbox. */
export const BROADCAST_REPLY_ALERT_MAX = 20;
/** Recipients delivered per alarm run of the sender's smart Inbox. */
export const BROADCAST_BATCH = 20;
export const BROADCAST_TITLE_MAX = 200;
export const BROADCAST_BODY_MAX = 4000;
/** The most rooms, and the most domains, in one audience. */
export const BROADCAST_RULE_MAX = 20;
/** The most emails in an audience's manual picks, and in its removed list. */
export const BROADCAST_PICK_MAX = 500;

/** "done": each person marks it as done ("Feito"). "ack": each person confirms they read it ("Ciente"). It is one
 *  state with two labels. */
export const BROADCAST_MODES = ["done", "ack"] as const;
export type BroadcastMode = (typeof BROADCAST_MODES)[number];

/** Why a person is not in the list. */
export const BROADCAST_EXCLUDED = [
  "self",
  "bot",
  "removed",
  "no_account",
  "out_of_reach",
] as const;
export type BroadcastExcluded = (typeof BROADCAST_EXCLUDED)[number];

/** The recipient's wait (D1 `waits`): ref c<task>. It stays until the task is done, not until it is read. */
export const broadcastWaitRef = (task: string) => `c${task}`;
export const isBroadcastWait = (wait: { ref: string }) =>
  wait.ref.startsWith("c");

/** A c wait's text: the mode and the due date, as "done|2026-12-19" ("ack|" with no due date). */
export const broadcastWaitText = (mode: BroadcastMode, due: string | null) =>
  `${mode}|${due ?? ""}`;
/** A c wait read back; null for any other wait. */
export function broadcastWait(wait: {
  ref: string;
  text: string;
}): { mode: BroadcastMode; due: string | null } | null {
  if (!isBroadcastWait(wait)) return null;
  const [mode, due] = wait.text.split("|"); // raw-text: a c wait's own text (mode|due), never a message
  return {
    mode: mode === "ack" ? "ack" : "done",
    due: due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
  };
}
/** A c wait as one line, for the catch-up e-mail and for agents: "Comunicado de Ana: marcar como feito até 2026-12-19". */
export function broadcastWaitLine(
  wait: { mode: BroadcastMode; due: string | null },
  from: string,
  en: boolean,
) {
  const what = en
    ? wait.mode === "ack"
      ? "confirm you read it"
      : "mark it as done"
    : wait.mode === "ack"
      ? "marcar como ciente"
      : "marcar como feito";
  const due = wait.due ? (en ? ` by ${wait.due}` : ` até ${wait.due}`) : "";
  return en
    ? `Announcement from ${from}: ${what}${due}`
    : `Comunicado de ${from}: ${what}${due}`;
}

/** A due day (YYYY-MM-DD) as the app shows it: "sex., 19/12" (pt) or "Fri, 12/19" (en). Any other text stays as it is. */
export function broadcastDueLabel(due: string, en: boolean) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  if (!m) return due;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toLocaleDateString(en ? "en-US" : "pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

/** The line that opens a recipient's thread, in the DM's main, by the sender: the title in bold, the body, the due
 *  date and what to do. One person's line in a DM: it alerts the recipient once (the DM rule). */
export function broadcastLine(input: {
  title: string;
  body: string;
  mode: BroadcastMode;
  due: string | null;
  en: boolean;
}) {
  const { en } = input;
  const head = `**${en ? "Announcement" : "Comunicado"}: ${input.title}**`;
  const due = input.due
    ? `\n\n${en ? "Due" : "Prazo"}: ${broadcastDueLabel(input.due, en)}`
    : "";
  const ask = en
    ? input.mode === "ack"
      ? "Mark this thread's task when you have read it."
      : "Mark this thread's task as done when you finish."
    : input.mode === "ack"
      ? "Marque a tarefa desta thread quando tiver lido."
      : "Marque a tarefa desta thread como feita quando terminar.";
  return `${head}\n\n${input.body}${due}\n\n_${ask}_`;
}

/** The sender's reminder in a pending thread: an @mention of the recipient. */
export const broadcastNudgeLine = (tag: string, title: string, en: boolean) =>
  en ? `@${tag} a reminder: ${title}` : `@${tag} lembrete: ${title}`;

/** The grouped replies of a broadcast with more than BROADCAST_REPLY_ALERT_MAX people, in its thread of the sender's
 *  smart Inbox. */
export function broadcastRepliesLine(
  names: readonly string[],
  n: number,
  en: boolean,
) {
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  const who = shown.join(", ") + (more > 0 ? ` +${more}` : "");
  return en
    ? `${n} new ${n === 1 ? "reply" : "replies"}: ${who}`
    : `${n} ${n === 1 ? "resposta nova" : "respostas novas"}: ${who}`;
}

/** The first line of the sender's own thread for a broadcast, in their smart Inbox. */
export const broadcastTrackLine = (
  title: string,
  total: number,
  en: boolean,
) =>
  en
    ? `**Announcement: ${title}**\n\nSent to ${total} ${total === 1 ? "person" : "people"}.`
    : `**Comunicado: ${title}**\n\nEnviado para ${total} ${total === 1 ? "pessoa" : "pessoas"}.`;

/** A recipient's state as the sender sees it. "queued": not delivered yet. "cancelled": the broadcast was closed
 *  before delivery. "failed": not delivered (out of reach at send time, or the room failed 3 times). "pending":
 *  delivered, not done. "done": the task (or its thread) is done. "dismissed": the sender took them out of the count
 *  ("Dispensar"): no wait, no reminder, and no delivery when it was still queued. */
export const BROADCAST_STATUSES = [
  "queued",
  "cancelled",
  "failed",
  "pending",
  "done",
  "dismissed",
] as const;
export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];
export function broadcastStatus(
  row: { state: string; done_at: number | null },
  closed: boolean,
): BroadcastStatus {
  if (row.state === "dismissed") return "dismissed";
  if (row.state === "queued") return closed ? "cancelled" : "queued";
  if (row.state === "failed") return "failed";
  return row.done_at ? "done" : "pending";
}

/** When "Lembrar pendentes" is allowed again, or null when it is allowed now. */
export const nudgeNextAt = (nudgedAt: number | null, now: number) =>
  nudgedAt && now - nudgedAt < BROADCAST_NUDGE_MS
    ? nudgedAt + BROADCAST_NUDGE_MS
    : null;

/** The tracking card's key in its message's card state (shared/card.ts): the sender's smart Inbox draws it as
 *  BroadcastTracker; other clients draw the plain card. */
export const BROADCAST_TRACK_KEY = "broadcast_track";
/** The most pending people the tracking card names. */
export const BROADCAST_TRACK_NAMES = 3;
/** The counts of one broadcast (src/broadcasts.ts COUNTS_SQL). `pending` and `done` count only delivered people who
 *  were not dismissed. `read` and `replied` count everyone. */
export type BroadcastCounts = Record<
  "queued" | "failed" | "pending" | "done" | "read" | "replied" | "dismissed",
  number
>;
/** The tracking card's state: what the sender's smart Inbox shows of one broadcast, changed in place when a person's
 *  state changes (Book.broadcastCard). `rev` grows on each change, so an open "Ver todos" knows to read again. */
export type BroadcastTrack = {
  v: 1;
  id: string;
  title: string;
  mode: BroadcastMode;
  due: string | null;
  total: number;
  created_at: number;
  sent_at: number | null;
  closed_at: number | null;
  nudged_at: number | null;
  counts: BroadcastCounts;
  /** Up to BROADCAST_TRACK_NAMES pending people, by name. */
  pending: { email: string; name: string | null; avatar: number | null }[];
  rev: number;
};

/** The tracking card of a message's card (its state), or null: not one. */
export function trackOf(
  card: string | null | undefined,
): BroadcastTrack | null {
  if (!card || !card.includes(`"${BROADCAST_TRACK_KEY}"`)) return null;
  try {
    const value = (JSON.parse(card) as { state?: Record<string, unknown> })
      .state?.[BROADCAST_TRACK_KEY] as Partial<BroadcastTrack> | undefined;
    if (
      !value ||
      typeof value !== "object" ||
      value.v !== 1 ||
      typeof value.id !== "string" ||
      typeof value.total !== "number" ||
      !value.counts ||
      typeof value.counts !== "object" ||
      !Array.isArray(value.pending)
    )
      return null;
    return value as BroadcastTrack;
  } catch {
    return null;
  }
}

/** The people still counted: delivered or on the way, not dismissed and not failed. */
export const trackActive = (c: BroadcastCounts) =>
  c.done + c.pending + c.queued;

const TRACK_T = {
  pt: {
    head: "Comunicado",
    people: (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`,
    due: (d: string) => `prazo ${d}`,
    closed: "encerrado",
    done: (mode: BroadcastMode) => (mode === "ack" ? "Ciente" : "Feito"),
    pending: "Pendentes",
    read: "Leram",
    replied: "Responderam",
    waiting: "Faltam",
    all: "Ver todos",
  },
  en: {
    head: "Announcement",
    people: (n: number) => `${n} ${n === 1 ? "person" : "people"}`,
    due: (d: string) => `due ${d}`,
    closed: "closed",
    done: (mode: BroadcastMode) => (mode === "ack" ? "Got it" : "Done"),
    pending: "Pending",
    read: "Read",
    replied: "Replied",
    waiting: "Still to do",
    all: "See all",
  },
};

/** The tracking card's raw spec (the server runs it through cardOf): a plain native card for the clients that do not
 *  draw the tracker (title, counts, the first pending names, a link to the thread), with the track in its state. */
export function trackCardSpec(track: BroadcastTrack, url: string, en: boolean) {
  const t = TRACK_T[en ? "en" : "pt"];
  const c = track.counts;
  const subtitle = [
    t.people(trackActive(c)),
    track.due ? t.due(track.due) : "",
    track.closed_at ? t.closed : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const field = (label: string, value: number) => ({
    type: "Field",
    props: { label, value: String(value) },
    children: [] as string[],
  });
  const names = track.pending
    .map((p) => p.name?.trim() || p.email.split("@")[0]!)
    .join(", ");
  const more = c.pending - track.pending.length;
  const elements: Record<
    string,
    { type: string; props: Record<string, unknown>; children: string[] }
  > = {
    card: {
      type: "Card",
      props: { title: `${t.head}: ${track.title}`.slice(0, 200), subtitle },
      children: ["f", ...(names ? ["w"] : []), "a"],
    },
    f: { type: "Fields", props: {}, children: ["f0", "f1", "f2", "f3"] },
    f0: field(t.done(track.mode), c.done),
    f1: field(t.pending, c.pending + c.queued),
    f2: field(t.read, c.read),
    f3: field(t.replied, c.replied),
    a: { type: "LinkButton", props: { label: t.all, url }, children: [] },
  };
  if (names)
    elements.w = {
      type: "Text",
      props: {
        content: `${t.waiting}: ${names}${more > 0 ? ` +${more}` : ""}`,
        style: "muted",
      },
      children: [],
    };
  return {
    root: "card",
    elements,
    state: { [BROADCAST_TRACK_KEY]: track },
  };
}
