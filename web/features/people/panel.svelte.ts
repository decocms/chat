import { untrack } from "svelte";
import { createPeopleRequest } from "./api";
import { canStillAsk, inviteMessage, writeToClipboard } from "./model";
import { createPeopleSession } from "./session";
import type { PeoplePanelProps, PersonToRemove } from "./types";

/** The people panel's state: the requests in flight, the DM that opens, the invite modal and the question before a
 *  person goes out. `props` gives the panel's props, read when they are needed. */
export function createPeoplePanel(props: () => PeoplePanelProps) {
  const session = untrack(() => createPeopleSession(props().room.id));
  const http = untrack(() => createPeopleRequest(props().room.id));
  const origin = typeof location === "undefined" ? "" : location.origin;
  let root: HTMLElement | null = null;
  /** The button that opened the question, and the one that opened the invite modal: the focus goes back there. */
  let trigger: HTMLElement | null = null;
  let toggle: HTMLButtonElement | null = null;

  /** The person whose DM is opening: one at a time, so a double click opens it once. */
  let opening = $state.raw<string | null>(null);
  let inviting = $state.raw(false);
  let asking = $state.raw(false);
  let person = $state.raw<PersonToRemove | null>(null);

  const request = () => props().request || http;
  const backTo = (element: HTMLElement | null) =>
    element?.isConnected ? element : root;
  const ask = (next: PersonToRemove, element: HTMLElement) => {
    person = next;
    trigger = element;
    asking = true;
  };
  const dispose = () => session.dispose();

  $effect(() => {
    const { room } = props();
    session.sync(room);
    if (person && !canStillAsk(room, person)) {
      asking = false;
      person = null;
    }
  });
  $effect(() => dispose);

  return {
    /** What the panel was given: the room, the texts and names, and how it looks. */
    get props() {
      return props();
    },
    session: session.state,
    label(email: string) {
      const { room, vb } = props();
      return room.names?.[email] || vb.name(email);
    },
    root(node: HTMLElement) {
      root = node;
      return () => {
        root = null;
      };
    },
    // ---- a person's DM ----
    get opening() {
      return opening;
    },
    async open(email: string) {
      const { onopen } = props();
      if (!onopen || opening) return;
      opening = email;
      try {
        await onopen(email);
      } catch {
        // The DM didn't open: the row stays, and a new click tries again.
      } finally {
        opening = null;
      }
    },
    // ---- invites and requests to enter ----
    /** "Convidar pessoas" opens the invite modal (Discord's pattern, Pamela, thread 9fea5a73). */
    get inviting() {
      return inviting;
    },
    set inviting(value: boolean) {
      inviting = value;
    },
    openInvite(event: MouseEvent) {
      if (event.currentTarget instanceof HTMLButtonElement)
        toggle = event.currentTarget;
      inviting = true;
    },
    afterInvite: () => backTo(toggle),
    copyInvite(email: string) {
      const { room, vb } = props();
      const text = inviteMessage(room, email, origin, vb.t);
      void session.copy(email, writeToClipboard(text));
    },
    resend: (email: string) => void session.mutate("resend", email, request()),
    approve: (email: string) =>
      void session.mutate("approve", email, request()),
    // ---- out of the room, or refused ----
    get asking() {
      return asking;
    },
    set asking(value: boolean) {
      asking = value;
    },
    get person() {
      return person;
    },
    askToRemove: (email: string, button: HTMLElement) =>
      ask({ email, action: "remove" }, button),
    askToRefuse: (email: string, button: HTMLElement) =>
      ask({ email, action: "deny" }, button),
    /** From the phone's ⋮: its item is gone when the question closes, so the focus goes back to the ⋮. */
    askFromMenu(email: string) {
      const button = root?.querySelector<HTMLElement>(
        `[data-person-menu="${CSS.escape(email)}"]`,
      );
      if (button) ask({ email, action: "remove" }, button);
    },
    async remove() {
      const selected = person;
      if (!selected) return;
      const { email, action } = selected;
      const success = await session.mutate(action, email, request());
      if (success && person === selected && !session.isPending(email))
        asking = false;
    },
    afterAsking: () => backTo(trigger),
  };
}
export type Panel = ReturnType<typeof createPeoplePanel>;
