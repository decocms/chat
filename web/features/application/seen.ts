/** The page is seen: its tab shows and its window has focus. Only then is a message read (Gimenes, deco.chat
 *  df22340d msg 3748): the room's read point (room.here visible) and the unread line (chat-viewport) follow it. */
export const pageSeen = (doc: Document) =>
  doc.visibilityState === "visible" && doc.hasFocus();

/** Calls `callback` when pageSeen changes. A blur into an iframe of the page keeps it seen, so the check waits for
 *  the focus to land (a task later). */
export function listenPageSeen(
  win: Window,
  doc: Document,
  callback: () => void,
) {
  let last = pageSeen(doc),
    timer: number | undefined;
  const check = () => {
    timer = undefined;
    const now = pageSeen(doc);
    if (now === last) return;
    last = now;
    callback();
  };
  const later = () => {
    if (timer === undefined) timer = win.setTimeout(check, 0);
  };
  doc.addEventListener("visibilitychange", check);
  win.addEventListener("focus", later);
  win.addEventListener("blur", later);
  return () => {
    if (timer !== undefined) win.clearTimeout(timer);
    doc.removeEventListener("visibilitychange", check);
    win.removeEventListener("focus", later);
    win.removeEventListener("blur", later);
  };
}
