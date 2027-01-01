import { tick } from "svelte";

/** The hover toolbar (8 reactions, reply, copy, link, each with a tooltip) was most of the time to show a room: about
 *  200 of 300 ms for 60 messages. It mounts on the first pointer or focus in the message. */
export function createMessageToolbar(article: () => HTMLElement | undefined) {
  let shown = $state.raw(false),
    // The phone's actions sheet (Gimenes #4402): a long press on the message opens it.
    sheet = $state.raw(false);
  let active = true;
  $effect(() => () => {
    active = false;
  });
  // Also while the message is still sending: the bar renders only once the room has it, and the room's copy keeps this
  // element, so a mouse that came in while it was sending gets no second pointerenter.
  const show = () => {
    shown = true;
  };
  /** Focus came from an element after this message (Shift+Tab). */
  function backwards(event: FocusEvent | MouseEvent) {
    const from =
        "relatedTarget" in event ? (event.relatedTarget as Node | null) : null,
      here = article();
    return (
      !!from &&
      !!here &&
      !here.contains(from) &&
      !!(here.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING)
    );
  }
  return {
    get shown() {
      return shown;
    },
    get sheet() {
      return sheet;
    },
    setSheet(open: boolean) {
      sheet = open;
    },
    show,
    /** Keyboard and screen readers: one cheap stop stands for the toolbar. Focus or a click mounts it and moves focus
     *  into it: to its last button when focus came backwards from after the message. */
    async enter(event: FocusEvent | MouseEvent) {
      const last = backwards(event);
      show();
      await tick();
      if (!active) return;
      const buttons = article()?.querySelectorAll<HTMLElement>(
        "[data-message-toolbar] button",
      );
      buttons?.[last ? buttons.length - 1 : 0]?.focus();
    },
    hold() {
      show();
      void tick().then(() => {
        if (active) sheet = true;
      });
    },
  };
}
