/** Where a phone's home list was when you opened something from it. The page of the home is built again on Back, and
 *  the browser restores its scroll before the rows are there. */
export function createListPlace(win: Window, doc: Document) {
  let top = 0;
  return {
    leave() {
      top = win.scrollY;
    },
    /** After the list is drawn: its scroll, then the row you opened takes the focus (it does not scroll). */
    restore(opened: { roomId: string; thread: string } | null, home: boolean) {
      if (home) win.scrollTo(0, top);
      if (!opened) return;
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
      row?.focus({ preventScroll: true });
    },
  };
}
