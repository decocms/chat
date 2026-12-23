/** Where a phone's home list was when you opened something from it. The home stays built under the page it opened, but
 *  it scrolls with the window, and the page over it had its own scroll. */
export function createListPlace(win: Window, doc: Document) {
  let top = 0;
  return {
    leave() {
      top = win.scrollY;
    },
    /** After the list is drawn: its scroll. */
    restore() {
      win.scrollTo(0, top);
    },
    /** Then the focus on the row you opened. It does not scroll, and it waits for the slide to start: it costs a draw. */
    focus(opened: { roomId: string; thread: string }, home: boolean) {
      const row = (
        home
          ? [
              `[data-thread-inbox-row="${CSS.escape(`${opened.roomId}/${opened.thread}`)}"]`,
              `[data-home-chat="${CSS.escape(opened.roomId)}"]`,
            ]
          : [
              `[data-room-threads-panel] [data-inbox-row="${CSS.escape(opened.thread)}"]`,
            ]
      )
        .map((selector) => doc.querySelector<HTMLElement>(selector))
        .find((node) => !!node);
      if (!row?.parentElement) return;
      // Not the row itself: its tooltip opens on any focus, and stays over the list. From its box, a screen reader reads
      // the row and Tab goes to it.
      const box = row.parentElement;
      box.tabIndex = -1;
      box.classList.add("outline-none");
      box.addEventListener("blur", () => box.removeAttribute("tabindex"), {
        once: true,
      });
      box.focus({ preventScroll: true });
    },
  };
}
