import { untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { welcomeLanding } from "../landing";
import type { WelcomeSession } from "../session";
import { welcomeText } from "../copy";
import type { Listener } from "./speech";
import { revealOf, type WelcomeLine, type WelcomeReveal } from "../model";

/** The last step: the room you made or picked. The guide says it takes you there, then the welcome fades and the room
 *  opens; your agent is called there with your request, or @chat welcomes you there when you skipped. */
export function createArrival(
  props: () => {
    session: WelcomeSession;
    listener: Listener;
    /** The lines on the page. */
    visible: readonly WelcomeLine[];
    /** Every line of the guide is on the page. */
    said: boolean;
    onopen: (room: string) => void;
    /** How much of the product shows around the conversation. */
    onreveal?: (reveal: WelcomeReveal) => void;
  },
) {
  let going = $state.raw(false);
  // Leaving for the room you landed in: what shows around the conversation stays as it was (the room's reveal is the
  // shell's, around the room), so nothing slides in here in the 250 ms before it goes.
  let leaving = $state.raw<WelcomeReveal | null>(null);
  // From the tap on a room to the room: what shows stays as it was before the tap (the sidebar does not come in here
  // only to go again; it comes in around the room).
  let held = $state.raw<WelcomeReveal | null>(null);
  const now = () => revealOf(props().listener.progress, props().visible);
  const reveal = $derived(leaving ?? held ?? now());
  const { onreveal } = $derived(props());
  $effect(() => {
    onreveal?.(reveal);
  });
  let fade: ReturnType<typeof setTimeout> | undefined;
  function leave(room: string) {
    const { onopen } = props();
    leaving = held ?? now();
    fade = setTimeout(
      () => {
        // The reveal around the room counts from when the room opens.
        welcomeLanding.update((l) =>
          l && l.room === room ? { ...l, at: Date.now() } : l,
        );
        onopen(room);
      },
      prefersReducedMotion.current ? 0 : 250,
    );
  }
  // After the guide's last line: 600 ms to read it, the welcome fades (250 ms), then the room. At once with reduced
  // motion.
  $effect(() => {
    const { listener, said } = props();
    const room = listener.progress.landed;
    if (!room || !said) return;
    const timer = setTimeout(
      () => leave(room.id),
      prefersReducedMotion.current ? 0 : 600,
    );
    return () => clearTimeout(timer);
  });
  const stop = () => clearTimeout(fade);
  $effect(() => stop);
  return {
    /** You chose a room: no other one now. */
    get going() {
      return going;
    },
    /** The conversation fades. */
    get leaving() {
      return leaving !== null;
    },
    /** How much of the product shows around the conversation. */
    get reveal() {
      return reveal;
    },
    land(room: { id: string; title: string }, made = false, idea = "") {
      const { session, listener } = props();
      if (going || listener.progress.landed) return;
      going = true;
      held = now();
      const key = made ? "kickoffMade" : "kickoffPicked";
      session.land(room, {
        made,
        idea,
        kickoff: listener.live.online
          ? (agent) => welcomeText(listener.lang, key, { agent, idea })
          : null,
      });
    },
  };
}
export type Arrival = ReturnType<typeof createArrival>;
