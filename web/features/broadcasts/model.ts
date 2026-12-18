// Broadcasts ("Comunicados", shared/broadcast.ts) in the app: the create screen's draft and the recipient's labels.
// Pure: no browser state. The screen is BroadcastComposer.svelte, the thread's card BroadcastCard.svelte.
import {
  BROADCAST_EXCLUDED,
  broadcastWait,
  type BroadcastExcluded,
  type BroadcastMode,
} from "../../../shared/broadcast";
import { closedRoom } from "../../../shared/dm";
import type {
  BroadcastAudience,
  BroadcastPreviewResult,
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
export const matches = (text: string, query: string) => {
  const hay = fold(text);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
};

/** The search's people: the ones the app already knows (people of your rooms and colleagues, from /api/me) and then
 *  the server's (past the 200 of /api/me), each once, without the ones already picked and without you. */
export function mergePeople(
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

/** A due day (YYYY-MM-DD) as the app shows it: "sex., 19/12" (pt) or "Fri, 12/19" (en). */
export function dueLabel(due: string, lang: "pt" | "en") {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  if (!m) return due;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toLocaleDateString(lang === "en" ? "en-US" : "pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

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
