// What one thread row says (ThreadRow.svelte), the same in a room's list (InboxList) and in the Inbox (ThreadInbox):
// its last line, its tooltip, and the keys that open it. Pure.
import type { EpicStatus } from "../../../shared/room";
import { flatText } from "../../../shared/inline/flatten";
import type { InboxPreviewWho } from "./inbox";
import { epicStatusLook } from "./model";

export type ThreadRowCopy = (
  pt: string,
  vars?: Record<string, string | number>,
) => string;

/** The newest line of a thread: a room's message, or the Inbox's `last`. */
export type ThreadRowLast = {
  author: string;
  text: string;
  /** "agent": an agent of `author` wrote it. */
  kind?: string | null;
  agentName?: string | null;
  via?: string | null;
};

/** Who wrote last, and what. Another person's agent says whose it is ("claude de Ana"): its "você" is its own human,
 *  not you. A mention reads as its name (the Inbox's line comes flat from the server, a room's does not). */
export function threadPreview(
  last: ThreadRowLast,
  me: string,
  name: (email: string) => string,
  t: ThreadRowCopy,
): { text: string; who: InboxPreviewWho } {
  const text = flatText(last.text);
  if (last.kind !== "agent")
    return {
      text,
      who:
        last.author === me
          ? { kind: "you" }
          : { kind: "person", name: name(last.author) },
    };
  const agent = last.agentName || "agent";
  const theirs = last.author && last.author !== me && last.author !== "ai";
  return {
    text,
    who: {
      kind: "agent",
      name: theirs
        ? t("{agent} de {name}", { agent, name: name(last.author) })
        : agent,
      via: last.via ?? undefined,
    },
  };
}

/** The row's preview: the last line, else how many replies the thread has (its last line is not loaded). */
export function lastLine({
  last,
  replies,
  me,
  name,
  t,
}: {
  last: ThreadRowLast | null;
  replies?: number;
  me: string;
  name: (email: string) => string;
  t: ThreadRowCopy;
}): { text: string; who: InboxPreviewWho } | null {
  if (last) return threadPreview(last, me, name, t);
  if (!replies) return null;
  const text =
    replies === 1 ? t("1 resposta") : t("{n} respostas", { n: replies });
  return { text, who: null };
}

export const draftLine = (draft: string | undefined, t: ThreadRowCopy) =>
  draft ? { label: t("Rascunho"), text: draft } : null;

const REASON: Readonly<Record<string, string>> = {
  mentioned: "você foi mencionado",
  wrote: "você escreveu",
  agent: "seu agent escreveu",
};
/** "Pra você: você escreveu, …": why a thread is on your list. A reason this app does not know is left out. */
export function threadWhy(why: readonly string[], t: ThreadRowCopy) {
  const known = why.flatMap((key) => (REASON[key] ? [t(REASON[key])] : []));
  return known.length ? `${t("Pra você:")} ${known.join(", ")}` : null;
}

export type ThreadRowAbout = {
  /** The thread's state; null: not known yet (a row made from a wait, before its page). */
  status: EpicStatus | null;
  /** The next open task, where the list has the tasks themselves (a room). */
  next?: string | null;
  owner?: string | null;
  /** The agent that works on it now, in words. */
  busy?: string | null;
  /** Why it is for you (the reasons' keys); null: it is not. What waits on you takes its place (threadAsk.ts
   *  whyLines). */
  why?: readonly string[] | null;
  /** When it was opened, as the row's time ("3 h"). */
  opened?: string | null;
};

/** The row's tooltip: the whole title, its state and progress, the next task, who owns it and which agent works on
 *  it, why it is for you, and its age. A part that the list does not know has no line. */
export function threadTip(
  row: {
    title: string;
    progress: { done: number; total: number };
    last?: string | null;
    /** Why the row is there (threadAsk.ts whyLines). */
    why?: readonly string[];
  } & Omit<ThreadRowAbout, "why">,
  t: ThreadRowCopy,
): string[] {
  const { done, total } = row.progress;
  return [
    row.title,
    [
      row.status && t(epicStatusLook(row.status).label),
      total ? t("{d}/{n} tarefas", { d: done, n: total }) : "",
    ]
      .filter(Boolean)
      .join(" · "),
    row.next
      ? `${t("Próxima:")} ${row.next}`
      : total && done >= total
        ? t("Todas feitas")
        : "",
    [row.owner && `${t("Dono:")} ${row.owner}`, row.busy]
      .filter(Boolean)
      .join(" · "),
    ...(row.why ?? []),
    [
      row.opened && t("aberta há {ago}", { ago: row.opened }),
      row.last && t("última há {ago}", { ago: row.last }),
    ]
      .filter(Boolean)
      .join(" · "),
  ].filter(Boolean);
}

export type RowShortcut = { hint: string; aria: string; tip: string };
/** The keys of the list's row number `digit` (1 to DIGIT_ROWS, inbox.ts `digitRow`), as this computer writes them. */
export function rowShortcut(
  digit: number,
  mac: boolean,
  t: ThreadRowCopy,
): RowShortcut {
  return {
    hint: mac ? `⌘${digit}` : `Ctrl+${digit}`,
    aria: mac ? `Meta+${digit} Control+${digit}` : `Control+${digit}`,
    tip: t("Atalho: {keys}", {
      keys: mac ? `⌘${digit}, ⌃${digit}` : `Ctrl+${digit}`,
    }),
  };
}
