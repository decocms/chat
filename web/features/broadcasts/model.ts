// Broadcasts ("Comunicados", shared/broadcast.ts) in the app: the create screen's draft and the recipient's labels.
// Pure: no browser state. The screen is BroadcastComposer.svelte, the thread's card BroadcastCard.svelte, the
// sender's tracking card BroadcastTracker.svelte and its "Ver todos" BroadcastPanel.svelte.
import {
  BROADCAST_EXCLUDED,
  broadcastDueLabel,
  broadcastWait,
  trackActive,
  type BroadcastCounts,
  type BroadcastExcluded,
  type BroadcastMode,
} from "../../../shared/broadcast";
import { matchContacts, type Contact } from "../app-navigation/contacts";
import { closedRoom } from "../../../shared/dm";
import type {
  BroadcastAudience,
  BroadcastPreviewResult,
  BroadcastRecipient,
  MeResult,
} from "../../../shared/schemas";
import type { Epic } from "../../../shared/room";

export type Copy = (
  pt: string,
  vars?: Record<string, string | number>,
) => string;
export type BroadcastPerson = {
  email: string;
  name: string | null;
  avatar: number | null;
};
/** A room the audience can name: one you are in, not a DM, a smart Inbox or a chat channel (src/broadcasts.ts
 *  resolveAudience). A group conversation is a room here. */
export type BroadcastRoom = { id: string; title: string };
/** The draft's "Para": what you picked, before the server resolves it. */
export type BroadcastDraftAudience = {
  people: BroadcastPerson[];
  domains: string[];
  rooms: BroadcastRoom[];
  /** People you took out of the list, by email. */
  exclude: string[];
};
export const emptyAudience = (): BroadcastDraftAudience => ({
  people: [],
  domains: [],
  rooms: [],
  exclude: [],
});

/** The request's audience (shared/schemas.ts BroadcastAudience). */
export const audienceBody = (a: BroadcastDraftAudience): BroadcastAudience => ({
  people: a.people.map((p) => p.email),
  domains: a.domains,
  rooms: a.rooms.map((r) => r.id),
  exclude: a.exclude,
});
/** Nothing picked yet: no preview to ask for. */
export const audienceEmpty = (a: BroadcastDraftAudience) =>
  !a.people.length && !a.domains.length && !a.rooms.length;

/** The rooms you can name, newest first. */
export function audienceRooms(me: Pick<MeResult, "books"> | null) {
  return (me?.books ?? [])
    .filter((b) => !b.dm && !closedRoom(b.id))
    .map((b) => ({ id: b.id, title: b.title?.trim() || b.id }));
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Every word of `query` is in `text` (accents and case ignored). */
const matches = (text: string, query: string) => {
  const hay = fold(text);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
};

/** The search's people: the ones the app already knows (people of your rooms and colleagues, from /api/me) and then
 *  the server's (past the 200 of /api/me), each once, without the ones already picked and without you. */
function mergePeople(
  local: readonly BroadcastPerson[],
  server: readonly BroadcastPerson[],
  picked: readonly string[],
  me: string,
  max = 8,
): BroadcastPerson[] {
  const seen = new Set([me, ...picked]);
  const out: BroadcastPerson[] = [];
  for (const person of [...local, ...server]) {
    if (seen.has(person.email)) continue;
    seen.add(person.email);
    out.push(person);
    if (out.length >= max) break;
  }
  return out;
}

/** The people "Para" offers for `typed`: none before a letter. */
export const peopleToAdd = (
  known: readonly Contact[],
  found: readonly BroadcastPerson[],
  audience: BroadcastDraftAudience,
  me: string,
  typed: string,
) =>
  typed
    ? mergePeople(
        matchContacts(known, typed).map(({ email, name, avatar }) => ({
          email,
          name,
          avatar,
        })),
        found,
        audience.people.map((person) => person.email),
        me,
      )
    : [];
export const roomsToAdd = (
  rooms: readonly BroadcastRoom[],
  audience: BroadcastDraftAudience,
  typed: string,
) =>
  rooms
    .filter(
      (room) =>
        !audience.rooms.some((r) => r.id === room.id) &&
        (!typed || matches(room.title, typed)),
    )
    .slice(0, typed ? 4 : 3);
export const domainsToAdd = (
  domains: readonly string[],
  audience: BroadcastDraftAudience,
  typed: string,
) =>
  domains.filter(
    (d) => !audience.domains.includes(d) && (!typed || matches(`@${d}`, typed)),
  );

/** Why a person is in the list, as a short label: "manual", "@domain" or the room's name. */
export function viaLabel(
  via: readonly string[],
  rooms: readonly BroadcastRoom[],
  t: Copy,
) {
  return via
    .map((v) =>
      v === "manual"
        ? t("escolhido por você")
        : v.startsWith("domain:")
          ? `@${v.slice(7)}`
          : v.startsWith("room:")
            ? (rooms.find((r) => r.id === v.slice(5))?.title ?? t("uma sala"))
            : "",
    )
    .filter(Boolean)
    .join(" · ");
}

/** Why someone was left out, in words. */
export function excludedLabel(reason: BroadcastExcluded, t: Copy) {
  switch (reason) {
    case "self":
      return t("você");
    case "bot":
      return t("bot ou agent");
    case "removed":
      return t("removido por você");
    case "no_account":
      return t("sem conta");
    case "out_of_reach":
      return t("fora do seu alcance");
  }
}

/** The people left out, without you. */
export const othersOut = (preview: Pick<BroadcastPreviewResult, "excluded">) =>
  preview.excluded.filter((person) => person.reason !== "self");

/** The excluded summary line: "Excluídos (4): você · 2 fora do seu alcance · 1 removido por você". */
export function excludedSummary(
  preview: Pick<BroadcastPreviewResult, "excluded_count">,
  t: Copy,
) {
  const parts = BROADCAST_EXCLUDED.flatMap((reason) => {
    const n = preview.excluded_count[reason] ?? 0;
    if (!n) return [];
    const label = excludedLabel(reason, t);
    return [reason === "self" ? label : `${n} ${label}`];
  });
  const total = Object.values(preview.excluded_count).reduce(
    (sum, n) => sum + n,
    0,
  );
  return total
    ? `${t("Excluídos ({n})", { n: total })}: ${parts.join(" · ")}`
    : "";
}

/** A due day (YYYY-MM-DD) as the app shows it: "sex., 19/12" (pt) or "Fri, 12/19" (en). The DM's line uses the same
 *  words (shared/broadcast.ts broadcastLine). */
export const dueLabel = (due: string, lang: "pt" | "en") =>
  broadcastDueLabel(due, lang === "en");

/** Today as a due day (YYYY-MM-DD), in the browser's time zone: the first day the calendar allows. */
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** A c wait (shared/broadcast.ts) as one line: "Comunicado de Ana · prazo sex., 19/12". */
export function broadcastWaitLabel(
  wait: {
    ref: string;
    text: string;
    author: string;
    author_name?: string | null;
  },
  t: Copy,
  lang: "pt" | "en",
) {
  const b = broadcastWait(wait);
  if (!b) return null;
  const from = wait.author_name || wait.author.split("@")[0] || wait.author;
  const head = t("Comunicado de {name}", { name: from });
  return b.due
    ? `${head} · ${t("prazo {date}", { date: dueLabel(b.due, lang) })}`
    : head;
}

/** What the recipient's button does, in words. */
export const doneLabel = (mode: BroadcastMode | string, t: Copy) =>
  mode === "ack" ? t("Ciente") : t("Marcar como feito");

/** A broadcast's thread as its card sees it: who you are in it, and whether it is done. `null`: not a broadcast. */
export function broadcastCardState(
  epic: Pick<Epic, "broadcast" | "tasks" | "done" | "status">,
  me: string,
) {
  const b = epic.broadcast;
  if (!b) return null;
  const task = epic.tasks[0];
  const recipient = task?.owner ?? null;
  const done =
    !!epic.done ||
    epic.status === "done" ||
    (!!task && (task.done || task.status === "done"));
  return {
    mode: (b.mode === "ack" ? "ack" : "done") as BroadcastMode,
    due: b.due ?? null,
    sender: b.sender,
    recipient,
    /** You are its recipient: the button is yours. */
    mine: !!recipient && recipient === me,
    done,
  };
}

// ---- the sender's tracking (BroadcastTracker.svelte, BroadcastPanel.svelte) ----

/** "Ver todos"'s filters. "out": people out of the count (dismissed, not delivered, cancelled), shown only when any. */
export type TrackFilter = "pending" | "done" | "replied" | "out";
export const TRACK_FILTERS: readonly TrackFilter[] = [
  "pending",
  "done",
  "replied",
  "out",
];
type TrackRow = Pick<BroadcastRecipient, "status" | "replied_at">;
/** The row is in this filter. Pendentes has the people on the way too (queued). */
function inFilter(row: TrackRow, filter: TrackFilter) {
  switch (filter) {
    case "pending":
      return row.status === "pending" || row.status === "queued";
    case "done":
      return row.status === "done";
    case "replied":
      return !!row.replied_at;
    case "out":
      return (
        row.status === "dismissed" ||
        row.status === "failed" ||
        row.status === "cancelled"
      );
  }
}
export function filterCounts(rows: readonly TrackRow[]) {
  return Object.fromEntries(
    TRACK_FILTERS.map((f) => [f, rows.filter((r) => inFilter(r, f)).length]),
  ) as Record<TrackFilter, number>;
}
export const peopleIn = (
  rows: readonly BroadcastRecipient[],
  filter: TrackFilter,
) => rows.filter((row) => inFilter(row, filter));
/** The rows once one person was taken out of the count, or brought `back` to the state they had. */
export const withStatus = (
  rows: readonly BroadcastRecipient[],
  email: string,
  back: boolean,
): BroadcastRecipient[] =>
  rows.map((row) => {
    if (row.email !== email) return row;
    if (!back) return { ...row, status: "dismissed" };
    return {
      ...row,
      status: row.done_at ? "done" : row.book_id ? "pending" : "queued",
    };
  });
/** The filter "Ver todos" opens on: Pendentes while anyone is pending, else Feitos. */
const firstFilter = (counts: Record<TrackFilter, number>): TrackFilter =>
  counts.pending ? "pending" : counts.done ? "done" : "replied";

/** The filter on screen: the one picked, else the one it opens on. */
export const filterOn = (
  rows: readonly TrackRow[],
  picked: TrackFilter | null,
) => picked ?? firstFilter(filterCounts(rows));

/** A time as the panel shows it: "14:02" today, "ter. 15:10" this week, "12/12 15:10" before. */
export function whenLabel(ts: number, lang: "pt" | "en", now = Date.now()) {
  const locale = lang === "en" ? "en-US" : "pt-BR";
  const at = new Date(ts),
    today = new Date(now);
  const time = at.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (at.toDateString() === today.toDateString()) return time;
  const day =
    now - ts < 6 * 864e5
      ? at.toLocaleDateString(locale, { weekday: "short" })
      : at.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" });
  return `${day} ${time}`;
}

/** One person's state, as the panel's row says it: "feito sex. 10:02", "pendente · leu ter. 15:10", "pendente · não
 *  leu", "dispensado", "não entregue". */
export function recipientState(
  row: Pick<BroadcastRecipient, "status" | "read_at" | "done_at" | "error">,
  mode: BroadcastMode,
  t: Copy,
  when: (ts: number) => string,
) {
  switch (row.status) {
    case "done":
      if (!row.done_at) return mode === "ack" ? t("ciente") : t("feito");
      return mode === "ack"
        ? t("ciente {when}", { when: when(row.done_at) })
        : t("feito {when}", { when: when(row.done_at) });
    case "pending":
      return `${t("pendente")} · ${
        row.read_at
          ? t("leu {when}", { when: when(row.read_at) })
          : t("não leu")
      }`;
    case "queued":
      return t("enviando");
    case "dismissed":
      return t("dispensado");
    case "cancelled":
      return t("encerrado antes do envio");
    case "failed":
      return row.error === "out_of_reach"
        ? t("fora do alcance")
        : t("não entregue");
  }
}

/** The card's count line, each side in its number: "1 feito · 2 pendentes", "2 cientes · 1 pendente". Pending has
 *  the people on the way too (queued). */
export function trackCountLabels(
  c: BroadcastCounts,
  mode: BroadcastMode,
  t: Copy,
) {
  const n = c.done;
  const waiting = c.pending + c.queued;
  return {
    done:
      mode === "ack"
        ? n === 1
          ? t("1 ciente")
          : t("{n} cientes", { n })
        : n === 1
          ? t("1 feito")
          : t("{n} feitos", { n }),
    waiting:
      waiting === 1 ? t("1 pendente") : t("{n} pendentes", { n: waiting }),
  };
}

/** How many people "Lembrar pendentes" reaches: the delivered people who are not done and were not dismissed (the
 *  server's nudgeBroadcast). "Ver todos" passes its rows, which change at once on "Dispensar"; the card's counts
 *  follow from the server a moment later. */
export const nudgeCount = (
  c: Pick<BroadcastCounts, "pending">,
  rows?: readonly Pick<BroadcastRecipient, "status">[] | null,
) => (rows ? rows.filter((r) => r.status === "pending").length : c.pending);

/** The card's progress: done of the people still counted (0..100). */
export const trackProgress = (c: BroadcastCounts) =>
  (c.done / Math.max(1, trackActive(c))) * 100;

/** The end of a done broadcast thread names who did it: its recipient, a person (only they mark it; src/book.ts
 *  refuses their agent), not "Agent fez". `null`: not a broadcast, or not done. */
export function broadcastDoneLine(
  epic: Pick<Epic, "broadcast" | "tasks" | "done" | "status">,
  t: Copy,
  name: (email: string) => string,
) {
  const card = broadcastCardState(epic, "");
  if (!card?.done || !card.recipient) return null;
  const who = name(card.recipient);
  return card.mode === "ack"
    ? t("{who} está ciente", { who })
    : t("{who} fez isso", { who });
}
