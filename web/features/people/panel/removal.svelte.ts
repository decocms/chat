import { canStillAsk, type PeopleRoom, type PersonToRemove } from "../model";
import type { PanelRequests } from "./requests.svelte";

/** The question before a person goes out of the room, an invite is cancelled or a request is refused. It closes by
 *  itself when the person left meanwhile, and the focus goes back to the button that opened it. */
export function createRemoval(
  room: () => PeopleRoom,
  requests: PanelRequests,
  /** Where the focus goes when that button is gone. */
  panel: () => HTMLElement | null,
) {
  let trigger: HTMLElement | null = null;
  let open = $state.raw(false);
  let person = $state.raw<PersonToRemove | null>(null);
  $effect(() => {
    if (!person || canStillAsk(room(), person)) return;
    open = false;
    person = null;
  });
  return {
    get open() {
      return open;
    },
    set open(value: boolean) {
      open = value;
    },
    get person() {
      return person;
    },
    ask(next: PersonToRemove, button: HTMLElement) {
      person = next;
      trigger = button;
      open = true;
    },
    async confirm() {
      const selected = person;
      if (!selected) return;
      const { email, action } = selected;
      const success = await requests.mutate(action, email);
      if (success && person === selected && !requests.isPending(email))
        open = false;
    },
    returnFocus: () => (trigger?.isConnected ? trigger : panel()),
  };
}
export type Removal = ReturnType<typeof createRemoval>;
