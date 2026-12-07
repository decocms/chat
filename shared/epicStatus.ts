// The status a thread shows (the pill in the thread bar, the icon in the sidebar). Browser-safe, no backend imports.
import type { Epic, EpicStatus } from "./room";

/** A thread has one stored status (Gimenes #4247): todo, doing, review or done. done is the Done tab,
 *  so the icon and the tab always agree. Tasks and production do not make it done; a person does, or an agent when no task of a person is open. */
export function epicStatus(epic: Pick<Epic, "status" | "done">): EpicStatus {
  if (epic.done || epic.status === "done" || epic.status === "dismissed")
    return "done";
  return epic.status === "doing" || epic.status === "review"
    ? epic.status
    : "todo";
}

/** What a person sends to mark a thread done (Gimenes #4249). The composer now asks "Marcar feito" instead (epic.status);
 *  the server still takes this exact phrase from anyone who types it. */
export const MARK_DONE = {
  pt: "Marcar como concluída",
  en: "Mark as done",
} as const;

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/[.!]+$/, "")
    .toLowerCase();

/** The message is "Marcar como concluída" or "Mark as done" (any case, accents and a final period optional). */
export const isMarkDone = (text: string) =>
  [MARK_DONE.pt, MARK_DONE.en].some((phrase) => fold(phrase) === fold(text));

/** A thread's open tasks that a person owns (Gui, thread 8b5d4a26): a task with an owner and no agent is that person's
 *  review or approval. While one is open an agent does not close the thread; with none open, an agent whose part is
 *  done and delivered closes it (update_thread status done). An agent's task has `agent` (its `a_` id). */
export const humanTasksOpen = <
  T extends { status: string; owner?: string | null; agent?: string | null },
>(
  tasks: readonly T[],
): (T & { owner: string })[] =>
  tasks.filter(
    (t): t is T & { owner: string } =>
      t.status !== "done" && !!t.owner && !t.agent,
  );
