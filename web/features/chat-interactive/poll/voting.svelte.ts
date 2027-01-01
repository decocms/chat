import { untrack } from "svelte";
import type { Poll } from "../../../../shared/room";
import { canClosePoll, pollIdentity } from "../model";
import { createInteractiveSession, idleState } from "../session";
import type { InteractiveProps } from "../types";

export type PollProps = InteractiveProps & { poll: Poll };

/** A poll's votes and its "Encerrar votação", with the question before it. `props` gives the view's props, read when
 *  they are needed. */
export function createVoting(props: () => PollProps) {
  let active = true;
  let status = $state.raw(idleState());
  let closing = $state.raw(false);
  let button: HTMLElement | null = null;
  /** The poll that the open question is about. */
  let asked = $state.raw<string | undefined>(undefined);
  const identity = $derived.by(() => {
    const { message, poll } = props();
    return JSON.stringify([
      message.id,
      message.thread,
      message.poll,
      pollIdentity(poll),
    ]);
  });
  const session = untrack(() =>
    createInteractiveSession(
      props().room.id,
      props().message.id,
      (next) => {
        status = next;
      },
      undefined,
      "poll",
    ),
  );
  const canClose = $derived(canClosePoll(props().room, props().poll));
  const canVote = $derived.by(() => {
    const { room, poll } = props();
    return !poll.closed && room.members.includes(room.me);
  });
  const dispose = () => {
    active = false;
    session.dispose();
  };
  $effect(() => {
    const { room } = props();
    untrack(() => session.sync(room));
  });
  $effect(() => {
    if (
      !canClose ||
      status.phase === "unconfirmed" ||
      (asked !== undefined && asked !== identity)
    )
      closing = false;
  });
  $effect(() => dispose);

  return {
    get status() {
      return status;
    },
    get canVote() {
      return canVote;
    },
    get canClose() {
      return canClose;
    },
    /** A vote or the close is on its way. */
    get waiting() {
      return status.phase === "pending" || status.phase === "unconfirmed";
    },
    vote(index: number, event: MouseEvent) {
      if (
        active &&
        event.currentTarget instanceof HTMLElement &&
        event.currentTarget.isConnected &&
        canVote
      )
        void session.vote(index, props().actions.request);
    },
    // ---- "Encerrar votação" ----
    get asking() {
      return closing && canClose && asked === identity;
    },
    set asking(open: boolean) {
      if (!open) closing = false;
    },
    ask(event: MouseEvent & { currentTarget: HTMLElement }) {
      if (!active || !canClose || !event.currentTarget.isConnected) return;
      button = event.currentTarget;
      asked = identity;
      closing = true;
    },
    close() {
      if (active && canClose && closing && asked === identity)
        void session.close(props().actions.request);
    },
    closeButton: () => button,
  };
}
export type Voting = ReturnType<typeof createVoting>;
