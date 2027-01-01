import type { ScheduleDesk, ScheduleSheet } from "./desk";

/** What is open over the composer, and the steps back from it. */
export function createOpening(
  props: () => {
    desk: ScheduleDesk;
    sheet: ScheduleSheet | null;
  },
) {
  /** The item of the list whose text is in the field. */
  let editing = $state.raw<string | null>(null);
  const open = $derived(props().sheet !== null);
  // What closes is drawn until it is gone.
  let last: ScheduleSheet | null = null;
  const sheet = $derived((last = props().sheet ?? last));
  $effect(() => {
    if (open) editing = null;
  });
  /** Esc, ×, a click outside: it ends the edit first, then goes from an item's time back to the list. */
  function stepBack() {
    if (editing) editing = null;
    else props().desk.close();
  }
  /** A finger already took the drawer away: the list comes up again as a new one. */
  function dropped() {
    const { desk } = props();
    const back = sheet?.kind === "when" && !!sheet.item;
    desk.closeAll();
    if (back) setTimeout(() => desk.open({ kind: "list" }), 0);
  }
  return {
    get open() {
      return open;
    },
    /** What is on screen. */
    get sheet() {
      return sheet;
    },
    get editing() {
      return editing;
    },
    set editing(next) {
      editing = next;
    },
    stepBack,
    dropped,
  };
}
