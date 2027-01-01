import { untrack } from "svelte";
import type { Decision, PanelProps } from "../../app/panels";
import { createDecisionsSession } from "./model";

/** "Apagar registro": which entry is asked about, and the deletes that wait for the room. */
export function createRemoval(
  props: () => Pick<PanelProps, "room" | "request"> & { list: Decision[] },
) {
  const session = untrack(() => createDecisionsSession(props().room.id));
  let decision = $state.raw<Decision | null>(null);
  let open = $state.raw(false);
  let trigger = $state.raw<HTMLElement | null>(null);
  $effect(() => {
    const { list } = props();
    session.sync(list);
    if (decision && !list.some((d) => d.id === decision!.id)) {
      open = false;
      decision = null;
    }
  });
  const stop = () => session.dispose();
  $effect(() => stop);
  return {
    /** The deletes on their way and what failed, by entry. */
    state: session.state,
    get decision() {
      return decision;
    },
    get open() {
      return open;
    },
    set open(next) {
      open = next;
    },
    /** The × that asked, while it is on the page. */
    get trigger() {
      return trigger?.isConnected ? trigger : null;
    },
    ask(next: Decision, from: HTMLElement) {
      decision = next;
      trigger = from;
      open = true;
    },
    confirm() {
      const { room, request } = props();
      if (decision) void session.remove(room.id, decision.id, request);
    },
  };
}
