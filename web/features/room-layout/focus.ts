import { createCell } from "../../lib/cell.svelte";
import { createEvent } from "../../lib/event";

/**
 * Expand: the open pane (an app, a file) takes the whole room. The sidebar,
 * the top bar and the chat step aside and the composer floats at its foot, so
 * you keep prompting while you look (Leandro #4340). Desktop only; Esc or the
 * pane's own button puts the room back.
 */
function createPaneFocus() {
  const on = createCell(false),
    changed = createEvent<boolean>();
  const set = (next: boolean) => {
    if (next === on.peek()) return;
    on.set(next);
    changed.tell(next);
  };
  return {
    get current() {
      return on.current;
    },
    peek: on.peek,
    /** Each change, in its own tick: what you write goes to the doc's thread or the chat's from that moment. */
    changed,
    set,
    toggle: () => set(!on.peek()),
  };
}
export const paneFocus = createPaneFocus();

/**
 * An app asked to open straight into full screen (the chat's app card), as
 * `<connection>/<tool>` (`room/<name>` for a room app): the apps pane opens it
 * in the file viewer's full-screen stage once that app is its open target.
 */
export const appFocusRequest = createCell<string | null>(null);
