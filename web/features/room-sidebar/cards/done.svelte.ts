import type { ChatActions } from "../../../app/chatTypes";

/**
 * "Marcar como feito" (or "Ciente") on a broadcast's card, for its recipient: the same command as the button in the
 * thread (BroadcastCard.svelte), drawn done at once in every list (the room's thread edit and the state module's
 * `done`). A refused one rolls back with an error.
 */
export function createDoneMarks(port: () => ChatActions["threadDone"]) {
  let failed = $state.raw<string | null>(null);
  const isDone = (id: string) => !!port()?.done.current.has(id);
  return {
    isDone,
    /** The thread whose mark was refused. */
    get failed() {
      return failed;
    },
    async mark(id: string) {
      const done = port();
      if (!done || isDone(id)) return;
      failed = null;
      if (!(await done.mark(id))) failed = id;
    },
  };
}
