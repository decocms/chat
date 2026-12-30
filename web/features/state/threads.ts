// The thread actions that every surface sends the same way (the Inbox's menu, a room's sidebar, a thread's card under
// its message): each one is the state module's intent, so the thread leaves every list at once and comes back in every
// list when the server refuses it.
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import {
  dismissThreadNotification,
  type NoticeAction,
} from "../room-sidebar/threadActions";
import type { StateModule } from "./index";
import * as intents from "./intents";

type Module = Pick<StateModule, "act" | "hold" | "setDismissed">;

/** "Dispensar notificações": out of every list at once, unless something came after what you saw (`seenId`, `at`);
 *  the server's answer keeps it dismissed until the thread is followed again. Says the result. */
export async function dismissThread(
  state: Module,
  request: (
    command: Extract<RoomCommand, { t: "thread.dismiss" }>,
  ) => Promise<CommandOutcome>,
  row: { book_id: string; thread: string; ts: number },
  seenId: number,
  say: (text: string, action?: NoticeAction) => void,
  t: (text: string) => string,
): Promise<Extract<CommandOutcome, object> | null> {
  // "Tentar de novo": the same intent again, so the thread leaves the lists again.
  const retry = () => void dismissThread(state, request, row, seenId, say, t);
  let answer: Awaited<ReturnType<typeof dismissThreadNotification>> | null =
    null;
  const { error } = await state.act({
    ...intents.dismiss(row.book_id, row.thread, seenId, row.ts),
    send: async () => {
      answer = await dismissThreadNotification(
        request,
        row.thread,
        seenId,
        say,
        t,
        retry,
      );
      if (answer.ok)
        state.setDismissed(
          row.book_id,
          row.thread,
          (answer as { dismiss_revision?: number }).dismiss_revision ?? 0,
        );
      return answer;
    },
  });
  if (!answer && error !== undefined)
    say(t("Não deu para dispensar as notificações."), {
      label: t("Tentar de novo"),
      run: retry,
    });
  return answer;
}

/** The thread was marked done (its room or `threadDone` has it): out of every list at once, until a copy of the
 *  server has it done. */
export function threadDone(state: Module, room: string, thread: string) {
  void state.act(intents.done(room, thread));
}
