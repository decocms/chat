import { prefersReducedMotion } from "svelte/motion";
import { lineDelay, type WelcomeLine } from "../model";
import { lineText, type Listener } from "./speech";

/** The guide's lines come one after another, as typed (a first run, or a new step); a conversation you come back to
 *  (`all`) shows at once (the effect brings `shown` down to the script's length). */
export function createPace(
  props: () => {
    lines: readonly WelcomeLine[];
    listener: Listener;
  },
  all: boolean,
) {
  let shown = $state.raw(all ? 1_000_000 : 1);
  $effect(() => {
    const { lines, listener } = props();
    if (shown >= lines.length) {
      shown = Math.min(shown, lines.length);
      return;
    }
    const next = lines[shown];
    if (!next) return;
    const timer = setTimeout(
      () => (shown += 1),
      // The words of the line before, for the reading pause.
      lineDelay(
        next,
        lineText(lines[shown - 1], listener),
        prefersReducedMotion.current,
      ),
    );
    return () => clearTimeout(timer);
  });
  return {
    /** How many lines are on the page. */
    get shown() {
      return shown;
    },
  };
}
