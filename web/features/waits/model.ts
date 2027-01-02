import type { MeResult } from "../../../shared/schemas";
import { threadWait, type ThreadWait } from "../../../shared/threadWait";
import { broadcastWaitLabel, dueLabel } from "../broadcasts/model";
export type WaitReference = Pick<MeResult["waits"][number], "ref">;
type WaitCopy = (pt: string, vars?: Record<string, string | number>) => string;
/** An open thread of yours (e<epic>) in words: why it is here, before how far its tasks went. */
const threadWaitLabel = (thread: ThreadWait) =>
  thread.stale
    ? "Parada há 3 dias"
    : thread.ready
      ? "Pronta pra fechar"
      : thread.status === "doing"
        ? "Em andamento"
        : "A fazer";
/** A wait's line: its text, or for an open thread of yours its state ("Pronta pra fechar · 3/3 tarefas"), or for a
 *  broadcast who sent it and when it is due ("Comunicado de Ana · prazo sex., 19/12"), or for an ask its text and
 *  the due day read from it, if any; the stored line of a thread
 *  or broadcast wait is machine-readable (shared/threadWait.ts, shared/broadcast.ts), never shown. */
export function waitText(
  wait: Pick<MeResult["waits"][number], "ref" | "text" | "author"> & {
    author_name?: string | null;
    due?: string | null;
  },
  t: WaitCopy,
  lang: "pt" | "en" = "pt",
) {
  const broadcast = broadcastWaitLabel(wait, t, lang);
  if (broadcast) return broadcast;
  const thread = threadWait(wait);
  // An ask with a due day read from its message (src/waitDue.ts): "me manda até sexta · prazo sex., 08/01".
  if (!thread)
    return wait.due
      ? `${wait.text} · ${t("prazo {date}", { date: dueLabel(wait.due, lang) })}`
      : wait.text;
  const label = t(threadWaitLabel(thread));
  return thread.total
    ? `${label} · ${t("{done}/{total} tarefas", { done: thread.done, total: thread.total })}`
    : label;
}
