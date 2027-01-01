import { untrack } from "svelte";
import { createPeopleRequest } from "../api";
import { inviteMessage, writeToClipboard, type PeopleAction } from "../model";
import type { PeoplePanelProps } from "../PeoplePanel.svelte";
import { createPeopleSession } from "../session";

/** The panel's requests about a person: an invite again, yes or no to who asks to enter, out of the room. They are
 *  forgotten with the panel. */
export function createPanelRequests(props: () => PeoplePanelProps) {
  const session = untrack(() => createPeopleSession(props().room.id));
  const http = untrack(() => createPeopleRequest(props().room.id));
  const origin = typeof location === "undefined" ? "" : location.origin;
  const mutate = (action: PeopleAction, email: string) =>
    session.mutate(action, email, props().request || http);
  const dispose = () => session.dispose();
  $effect(() => session.sync(props().room));
  $effect(() => dispose);
  return {
    state: session.state,
    mutate,
    isPending: session.isPending,
    resend: (email: string) => void mutate("resend", email),
    approve: (email: string) => void mutate("approve", email),
    copyInvite(email: string) {
      const { room, vb } = props();
      const text = inviteMessage(room, email, origin, vb.t);
      void session.copy(email, writeToClipboard(text));
    },
  };
}
export type PanelRequests = ReturnType<typeof createPanelRequests>;
