import { tick } from "svelte";
import type { ChatBridge } from "../../../app/chatTypes";
import { snackbar } from "../../snackbar/store";
import type { RunRoomCommand } from "../newThread";
import {
  dropSent,
  newThreadTarget,
  openTarget,
  rememberRoom,
  textBack,
  threadRequest,
  type NewThreadTarget,
} from "../newThreadLauncher";

/** The room's commands, through threadRequest: the message (or poll) first makes the thread, then goes into it. */
export function createThreadSend(
  launcher: () => {
    target: NewThreadTarget | null;
    /** The room that the thread goes to, and its name. */
    room: string | null;
    title: string;
    account: string;
    t: ChatBridge["t"];
    run: (room: string) => RunRoomCommand;
    openThread: (room: string, thread: string) => void;
  },
) {
  /** ⌘Enter sent this one: make the thread and stay. A plain Enter or the send button: open it. */
  let stay = false;
  let failed = $state.raw(false);
  const target = $derived(launcher().target);
  const room = $derived(launcher().room);
  const account = $derived(launcher().account);
  $effect(() => {
    if (target) failed = false;
  });

  function made(
    now: NewThreadTarget,
    id: string,
    thread: string,
    clientId: string | undefined,
    sender: string,
  ) {
    const { t, title, openThread } = launcher();
    // Closed while a voice message was going: you are somewhere else, and you stay there.
    const staying = stay || openTarget() !== now;
    stay = false;
    rememberRoom(null);
    if (clientId) dropSent(sender, id, clientId);
    if (openTarget() === now) newThreadTarget.set(null);
    const openIt = () =>
      now.mode === "room" ? now.onopen(thread) : openThread(id, thread);
    if (!staying) return openIt();
    snackbar.notice(t("Thread criada em {room}", { room: title }), 8_000, {
      label: t("Abrir"),
      run: openIt,
    });
  }

  async function refused(
    id: string,
    clientId: string | undefined,
    sender: string,
  ) {
    stay = false;
    failed = true;
    await tick();
    textBack(sender, id, clientId);
  }

  const requestFor = (now: NewThreadTarget, id: string, sender: string) => {
    const { t, run } = launcher();
    return threadRequest(now.mode === "room" ? now.run : run(id), {
      fallbackTitle: t("Thread"),
      ...(now.mode === "inbox" ? { via: "inbox" as const } : {}),
      made: (thread, clientId) => made(now, id, thread, clientId, sender),
      failed: (clientId) => void refused(id, clientId, sender),
    });
  };
  const request = $derived(
    target && room ? requestFor(target, room, account) : null,
  );

  return {
    get request() {
      return request;
    },
    /** The last thread was not made. */
    get failed() {
      return failed;
    },
    /** Another room: what failed is not about it. */
    forget() {
      failed = false;
    },
    /** What the next send does: make the thread and stay here, or open it. */
    stayAfter(next: boolean) {
      stay = next;
    },
    /** A voice message takes some seconds: you may have closed this window meanwhile. The recording is in its draft
     *  again. */
    voiceBack() {
      stay = false;
      if (openTarget()) failed = true;
      else
        snackbar.show(
          "generic",
          undefined,
          launcher().t(
            "A mensagem de voz não foi enviada. Ela está em Nova thread.",
          ),
        );
    },
  };
}
export type ThreadSend = ReturnType<typeof createThreadSend>;
