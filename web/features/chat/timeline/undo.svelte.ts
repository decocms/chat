import type { ChatProps } from "../../../app/chatTypes";
import { startedThread, THREAD_UNDO_MS } from "../threadUndo";

type Started = { id: string; at: number } | null;

/**
 * "Thread criada · Desfazer" (Gimenes #4310): only in the thread that you just started from a message in main, for
 * THREAD_UNDO_MS, and only while nobody wrote in it.
 */
export function createThreadUndo(
  props: () => ChatProps,
  started: () => Started,
) {
  function canUndo() {
    const { origin, replyCount = 0, thread } = props(),
      one = started();
    return (
      !!origin &&
      replyCount === 0 &&
      one?.id === thread &&
      Date.now() - one.at < THREAD_UNDO_MS
    );
  }
  const offered = $derived.by(canUndo);
  $effect(() => {
    const one = started();
    if (!one || one.id !== props().thread) return;
    const timer = setTimeout(
      () => startedThread.update((now) => (now?.id === one.id ? null : now)),
      Math.max(0, one.at + THREAD_UNDO_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  });
  return {
    get offered() {
      return offered;
    },
    async undo() {
      const { origin, actions, thread } = props();
      startedThread.set(null);
      const outcome = await actions.request({ t: "epic.del", id: thread });
      if (outcome.ok && origin)
        props().actions.navigate(origin.id, origin.thread);
    },
  };
}
