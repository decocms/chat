import { localTimes } from "../chat/time";
import {
  EPIC_STATUSES,
  type Epic,
  type EpicStatus,
  type Room,
  type Suggestion,
} from "../../../shared/room";
import type { IconName } from "../../lib/studio/icons";
import { bornFrom, prettyModel } from "../chat/model";
import { epicStatus as storedStatus } from "../../../shared/epicStatus";
import { callableOf } from "../agents/model";
import { targetHref } from "../home/model";
import type { RoomCommand } from "../../../shared/commands";
/** A thread has 4 states (Gimenes #3989): to do, doing, in review
 * (stored as `review`) and done. An old client's `dismissed` shows as done. */
export const epicStatus = (
  epic: Parameters<typeof storedStatus>[0],
): EpicStatus => {
  const status = storedStatus(epic);
  return status === "dismissed" ? "done" : status;
};
/** How each thread state looks: the thread bar's pill and menu, and the sidebar's icon. `text` tints the icon alone. */
const epicStatusLooks = {
  todo: {
    label: "A fazer",
    icon: "circle",
    pill: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  doing: {
    label: "Fazendo",
    icon: "clock",
    pill: "bg-warning/15 text-warning",
    text: "text-warning",
  },
  review: {
    label: "Em revisão",
    icon: "eye",
    // The tint stays light in dark mode: tint from the text color like the others.
    pill: "bg-brand-purple-text/15 text-brand-purple-text",
    text: "text-brand-purple-text",
  },
  done: {
    label: "Feito",
    icon: "check-circle",
    pill: "bg-success/15 text-success",
    text: "text-success",
  },
  dismissed: {
    label: "Feito",
    icon: "check-circle",
    pill: "bg-success/15 text-success",
    text: "text-success",
  },
} satisfies Record<
  EpicStatus,
  { label: string; icon: IconName; pill: string; text: string }
>;
export const epicStatusLook = (status: EpicStatus) => epicStatusLooks[status];
/** The status menu, in this order: the 4 states (dismissed is done). */
export const epicStatusChoices = EPIC_STATUSES.filter(
  (value) => value !== "dismissed",
).map((value) => ({
  value,
  ...epicStatusLooks[value],
}));
import type { AgentsResult } from "../../../shared/schemas";
export type Presence = Pick<AgentsResult, "agents" | "sandboxes"> &
  Partial<Pick<AgentsResult, "mine" | "machines" | "callable">>;
export { suggestionIdentity } from "../../../shared/suggestions";
export { sandboxCost } from "../../../shared/sandboxCost";
export const epicIdentity = (value: Epic) => JSON.stringify(value);
export function suggestionAt(room: Room, thread: string) {
  if (!/^pre:\d+$/.test(thread)) return undefined;
  return room.suggestions[Number(thread.slice(4))];
}
/** The open thread's own title (a suggestion or an epic); undefined for the main thread or a thread that is gone. */
export function threadTitle(room: Room, thread: string) {
  const title =
    suggestionAt(room, thread)?.title ??
    room.epics.find((epic) => epic.id === thread)?.title;
  // A call thread's "Call · 2026-11-25 17:30 UTC" reads in this device's time zone.
  return title === undefined ? undefined : localTimes(title);
}
export function messageCount(
  room: Pick<Room, "messages" | "counts" | "countsAt">,
  thread: string,
) {
  const loaded = room.messages.filter((message) => message.thread === thread);
  return room.counts
    ? (room.counts[thread] ?? 0) +
        loaded.filter((message) => message.id > (room.countsAt ?? 0)).length
    : loaded.length;
}
/** The threads that a message shows: the ones born from it (bornFrom), and the ones asked inside the thread it started
 *  that stand beside that thread (threads go 2 levels deep, so a request inside a sub-thread opens its sibling). */
export function threadsAt(epics: readonly Epic[], messageId: number) {
  const started = new Map(
    epics
      .filter((epic) => epic.parent && epic.from_msg === messageId)
      .map((epic) => [epic.id, epic.parent]),
  );
  return epics.filter(
    (epic) =>
      bornFrom(epic, messageId) ||
      (!!epic.asked &&
        !!epic.parent &&
        started.get(epic.asked.thread) === epic.parent),
  );
}
/** The thread each thread was born in, by id: the one that has its origin message (`parent`), else the one that has the
 *  request its line links (`asked`: a sibling), else the first thread of the same message in main (the request's own
 *  thread). A first thread with no owner is a backlog one, not the request's: then they are all side by side. */
export function threadParents(
  epics: readonly Pick<
    Epic,
    "id" | "from_msg" | "parent" | "asked" | "owner" | "created"
  >[],
) {
  const first = new Map<number, (typeof epics)[number]>(),
    parents = new Map<string, string>();
  for (const epic of epics) {
    if (epic.from_msg == null) continue;
    const had = first.get(epic.from_msg);
    if (!had || (epic.created ?? 0) < (had.created ?? 0))
      first.set(epic.from_msg, epic);
  }
  for (const epic of epics) {
    const own = epic.from_msg == null ? undefined : first.get(epic.from_msg);
    const parent = epic.parent ?? epic.asked?.thread ?? (own?.owner && own.id);
    if (parent && parent !== epic.id) parents.set(epic.id, parent);
  }
  return parents;
}
/** Preserve loaded newest-message precedence, descendant traversal cap and summarized versions. */
export function treeFiles(
  room: Pick<Room, "epics" | "messages">,
  epicId: string,
) {
  const ids = [epicId],
    children = new Map<string, string[]>();
  for (const epic of room.epics)
    if (epic.parent)
      children.set(epic.parent, [
        ...(children.get(epic.parent) ?? []),
        epic.id,
      ]);
  for (let index = 0; index < ids.length && ids.length < 60; index++)
    for (const child of children.get(ids[index]) ?? [])
      if (!ids.includes(child)) ids.push(child);
  type File = NonNullable<Epic["files"]>[number];
  const names = new Map<
    string,
    { file: File; seen: Set<string>; count: number }
  >();
  for (let index = room.messages.length - 1; index >= 0; index--) {
    const message = room.messages[index]!;
    if (!ids.includes(message.thread)) continue;
    for (const file of message.files ?? []) {
      const previous = names.get(file.name);
      if (previous) previous.seen.add(file.id);
      else
        names.set(file.name, {
          file: { id: file.id, name: file.name, type: file.type, n: 1 },
          seen: new Set([file.id]),
          count: 0,
        });
    }
  }
  for (const id of ids)
    for (const file of room.epics.find((epic) => epic.id === id)?.files ?? []) {
      const previous = names.get(file.name);
      if (previous)
        previous.count = Math.max(previous.count, file.n, previous.seen.size);
      else
        names.set(file.name, { file, seen: new Set([file.id]), count: file.n });
    }
  return [...names.values()].map(({ file, seen, count }) => ({
    ...file,
    n: Math.max(count, seen.size),
  }));
}
/** Dedicated Fire Haiku and all-room listeners are not duplicate room workers. */
export function roomListenerCount(presence: Presence, email: string) {
  return presence.agents.filter(
    (agent) =>
      agent.email === email &&
      agent.listening &&
      !agent.all_rooms &&
      !/haiku/i.test(agent.who || ""),
  ).length;
}
export function agentRows(presence: Presence, email: string) {
  const seen = new Set<string>();
  return presence.agents
    .filter((agent) => agent.email === email)
    .sort((a, b) => Number(b.listening) - Number(a.listening))
    .filter((agent) => {
      const id = prettyModel(agent.who) + agent.repo;
      if (agent.listening) {
        seen.add(id);
        return true;
      }
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, Math.max(3, roomListenerCount(presence, email)));
}
/** One agent row under a person (sidebar, Equipe). */
export type PresenceRow = {
  key: string;
  /** Its @name here (claude, claude-2, a role). */
  name: string | null;
  role: string | null;
  /** What picks its mark: its kind, or the model it reported. */
  via: string;
  /** The model a process of it reports (Opus 4.5); null = no process here. */
  who: string | null;
  repo: string | null;
  /** Its switch here. */
  on: boolean;
  /** On, and a process of it waits on this room now: the green dot. */
  listening: boolean;
  all_rooms: boolean;
  seen_at: number | null;
  context: AgentRow["context"];
};
/** The rows under a person. Yours are the room's list (shared/callable.ts), so the sidebar says what the agents popover
 *  and the @ list say: each name once, its kind, its switch, green only when on and listening. Another person's are
 *  the processes the room sees (their list is theirs). */
export function presenceRows(
  presence: Presence,
  email: string,
  me?: string,
): PresenceRow[] {
  if (me && email === me)
    return callableOf(presence, me)
      .filter((row) => row.email === me)
      .map((row) => {
        const process = presence.agents.find((a) => a.id === row.process);
        return {
          key: `${row.source}:${row.id}`,
          name: row.name,
          role: process?.role ?? null,
          via: row.kind,
          who: process?.who ?? null,
          repo: process?.repo ?? null,
          on: row.on,
          listening: row.listening,
          all_rooms: process?.all_rooms ?? false,
          seen_at: process?.seen_at ?? null,
          context: row.context,
        };
      });
  return agentRows(presence, email).map((agent, index) => ({
    key: `${index}:${agent.id ?? agent.who}`,
    name: agent.name ?? null,
    role: agent.role ?? null,
    via: agent.who,
    who: agent.who,
    repo: agent.repo,
    on: true,
    listening: agent.listening,
    all_rooms: agent.all_rooms,
    seen_at: agent.seen_at,
    context: agent.context,
  }));
}
export function contextPercent(tokens: number, window: number) {
  return Number.isFinite(tokens) && Number.isFinite(window) && window > 0
    ? Math.max(0, Math.min(100, Math.round((tokens / window) * 100)))
    : 0;
}
/** The context bar's color: green, yellow from 60%, red from 80%
 * (the runner compacts a free Claude at 75%). */
export const contextTone = (percent: number) =>
  percent >= 80 ? "hot" : percent >= 60 ? "mid" : "ok";
/** Short token counts: 1.2M, 180k. */
export const compactTokens = (value: number) =>
  value >= 1e6
    ? `${+(value / 1e6).toFixed(1)}M`
    : `${Math.round(value / 1000)}k`;
export type AgentRow = Presence["agents"][number];
export type ContextSection = {
  key: "context" | "five_hour" | "seven_day";
  label: string;
  percent: number;
  detail: string;
};
/** The hover card's meters: context, then the plan's limits that
 * are present and not yet reset. Empty when the agent reports no context. */
export function contextSections(
  context: AgentRow["context"],
  t: (text: string, vars?: Record<string, string | number>) => string,
  locale: string,
  now = Date.now(),
): ContextSection[] {
  if (!context) return [];
  const percent = contextPercent(context.tokens, context.window);
  const sections: ContextSection[] = [
    {
      key: "context",
      label: t("Contexto"),
      percent,
      detail: `${percent}% · ${compactTokens(context.tokens)}/${compactTokens(context.window)}`,
    },
  ];
  for (const key of ["five_hour", "seven_day"] as const) {
    const limit = context.limits?.[key];
    if (!limit || limit.r * 1000 < now) continue;
    const date = new Date(limit.r * 1000),
      time = date.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
      });
    const at =
      key === "five_hour"
        ? time
        : `${date.toLocaleDateString(locale, { weekday: "short" }).replace(".", "")} ${time}`;
    sections.push({
      key,
      label: t(key === "five_hour" ? "Sessão de 5h" : "Semana"),
      percent: Math.max(0, Math.min(100, Math.round(limit.p))),
      detail: t("{p}% · reseta {at}", { p: Math.round(limit.p), at }),
    });
  }
  return sections;
}

/** A thread's link to share: the room with `?t=<thread>`, as every link to a thread in the app (targetHref). */
export const threadLink = (origin: string, roomId: string, thread: string) =>
  new URL(targetHref({ roomId, thread }), origin).href;

/**
 * The thread menu's status item, as the status pill sets it (Book.setEpicStatus): an open thread
 * becomes done and its open tasks close (like "Mark as done"); a done thread opens again (doing).
 * Done is the shown state (epicStatus): the `done` flag or a stored `done` or `dismissed` status.
 */
export const threadMenuStatus = (
  epic: Pick<Epic, "id" | "done" | "status">,
  via: "menu" | "shortcut" = "menu",
): Extract<RoomCommand, { t: "epic.status" }> => ({
  t: "epic.status",
  id: epic.id,
  status: epicStatus(epic) === "done" ? "doing" : "done",
  via,
});

/** Whether a key press marks the open thread done or reopens it (like WhatsApp): ⌘⇧E on a Mac, Ctrl+Shift+E elsewhere. */
export const isThreadDoneKey = (
  event: Pick<
    KeyboardEvent,
    "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
  mac: boolean,
) =>
  event.code === "KeyE" &&
  event.shiftKey &&
  !event.altKey &&
  (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

/** The keys of isThreadDoneKey, as this computer writes them. */
export const threadDoneKeys = (
  mac = typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
) => (mac ? "⌘⇧E" : "Ctrl+Shift+E");
