import { visible } from "../../lib/visible";

/**
 * The ways out of the phone's composer, with no button on the screen: the keyboard closes, a tap on the conversation, a
 * pull down on the field. Over a pane they go back to the bar (the system's Back is layers.ts; Escape is PhoneRoomBar).
 * In a conversation the field stays, and only its keyboard goes (`leaveField`).
 *
 * All of them may miss a close, and then the field stays and another way works. None may take a field that you still
 * use, so what is not clear leaves it open.
 */

/** A keyboard that is down for this long is closed: the focus that goes from one field to another drops it a moment. */
const DOWN_MS = 180;
/** A press that is this near is why the keyboard went: a button, a menu, a link, a long press on a text. */
const PRESS_MS = 700;
/** After a turn of the phone, or the app's return, the keyboard comes and goes by itself. */
const SETTLE_MS = 1_000;
/** The pencil's second tap lands on the conversation. */
const OPENING_MS = 300;
/** Longer, the finger selects a text or opens a menu. */
const TAP_MS = 500;
/** How far a pull goes before it is one, before it closes, and the most that the field follows it. */
const PULL_START_PX = 8,
  PULL_CLOSE_PX = 36,
  PULL_MAX_PX = 72;
/** A finger that waits first moves the caret or a selection. */
const PULL_WAIT_MS = 250;

const CONTROL =
  'a, button, input, select, textarea, label, summary, iframe, img, audio, video, [tabindex]:not([tabindex="-1"]), [contenteditable], [role=button], [role=link]';
const SPEAKING = "[data-composer-recording], [data-voice-bar]";
const LISTS = "[data-composer-suggestions], [role=menu]";
const OVER =
  'dialog[open], [role=dialog], [role=alertdialog], [data-slot="dropdown-menu-content"]';

/** Watches an open composer until the return value runs. `close` runs at most once. */
export function closeField({
  composer,
  chat,
  close,
}: {
  /** The composer's cell. */
  composer: HTMLElement;
  /** The conversation's scroller. */
  chat: HTMLElement;
  close(): void;
}) {
  const doc = composer.ownerDocument,
    win = doc.defaultView!,
    root = doc.documentElement,
    stop = new AbortController(),
    openedAt = win.performance.now();
  const now = () => win.performance.now();
  const shown = (within: ParentNode, what: string) =>
    [...within.querySelectorAll<HTMLElement>(what)].some(
      (node) => node.dataset.state !== "closed" && visible(node),
    );
  const isField = (node: EventTarget | null) =>
    node instanceof win.HTMLTextAreaElement && composer.contains(node);
  /** You talk, or something is open over the composer. */
  const held = () => shown(composer, SPEAKING) || shown(doc, OVER);
  /** A text of the conversation is selected. */
  const selects = () => {
    const selection = doc.getSelection();
    return (
      !!selection &&
      !selection.isCollapsed &&
      chat.contains(selection.anchorNode)
    );
  };
  function done() {
    if (stop.signal.aborted) return;
    end();
    close();
  }

  // 1. The keyboard: `data-keyboard` (app-navigation/keyboard.ts) is the visual viewport and the focus. A hardware
  // keyboard never sets it, and a keyboard of another height keeps it.
  let ours = false,
    down = 0,
    pressing = false,
    pressedAt = -Infinity,
    settlesAt = -Infinity,
    width = win.innerWidth;
  const keyboard = () => root.hasAttribute("data-keyboard");
  function keyboardMoved() {
    win.clearTimeout(down);
    if (keyboard()) ours = isField(doc.activeElement);
    else if (ours) down = win.setTimeout(keyboardClosed, DOWN_MS);
  }
  function keyboardClosed() {
    if (keyboard()) return;
    ours = false;
    const focused = doc.activeElement;
    if (
      // iOS's "Done" can leave the focus on nothing. On another control, that control has it now.
      (focused && focused !== doc.body && !isField(focused)) ||
      pressing ||
      now() - pressedAt < PRESS_MS ||
      now() < settlesAt ||
      // The camera, the file picker, another app.
      doc.visibilityState !== "visible" ||
      !doc.hasFocus() ||
      selects() ||
      shown(composer, LISTS) ||
      held()
    )
      return;
    done();
  }
  const watcher = new win.MutationObserver(keyboardMoved);
  watcher.observe(root, { attributeFilter: ["data-keyboard"] });
  keyboardMoved();
  // From another field to this one, or away from it, the keyboard stays up.
  const focusMoved = () => {
    if (keyboard()) ours = isField(doc.activeElement);
  };
  const settle = () => (settlesAt = now() + SETTLE_MS);

  // 2. A tap on the conversation, where there is nothing to press. What is a control, a selection, a scroll or a long
  // press stays that, and the field stays too.
  let tap: { at: number } | null = null;
  function pressed(event: PointerEvent) {
    if (!isField(event.target)) pressing = true;
    tap =
      event.isPrimary &&
      event.target instanceof win.Element &&
      chat.contains(event.target) &&
      !event.target.closest(CONTROL) &&
      now() - openedAt > OPENING_MS &&
      // Before this press closes the menu or drops the selection: that was all it did.
      !shown(composer, LISTS) &&
      !selects() &&
      !held()
        ? { at: now() }
        : null;
  }
  function released(event: PointerEvent) {
    if (pressing) pressedAt = now();
    pressing = false;
    if (event.type === "pointercancel") tap = null;
  }
  function tapped(event: MouseEvent) {
    const mine = tap;
    tap = null;
    if (
      mine &&
      now() - mine.at < TAP_MS &&
      !event.defaultPrevented &&
      !selects()
    )
      done();
  }

  // 3. A pull down on the field. It follows the finger, as a drawer does.
  let pull: { x: number; y: number; at: number; on: boolean } | null = null,
    follow: Animation | null = null;
  function pullStart(event: TouchEvent) {
    const [touch] = event.touches,
      target = event.target;
    pull =
      touch &&
      event.touches.length === 1 &&
      target instanceof win.Element &&
      (isField(target) ? target.scrollTop <= 0 : !target.closest(CONTROL)) &&
      !target.closest(LISTS) &&
      !held()
        ? { x: touch.clientX, y: touch.clientY, at: now(), on: false }
        : null;
  }
  function pullMove(event: TouchEvent) {
    const [touch] = event.touches;
    if (!pull || !touch) return;
    const x = Math.abs(touch.clientX - pull.x),
      y = touch.clientY - pull.y;
    if (!pull.on) {
      if (Math.max(x, Math.abs(y)) < PULL_START_PX) return;
      if (y <= x || now() - pull.at > PULL_WAIT_MS || !event.cancelable) {
        pull = null;
        return;
      }
      pull.on = true;
      follow = composer.animate(
        { transform: ["none", `translateY(${PULL_MAX_PX}px)`] },
        { duration: PULL_MAX_PX, fill: "both" },
      );
      follow.pause();
    }
    event.preventDefault();
    if (follow) follow.currentTime = Math.min(PULL_MAX_PX, Math.max(0, y));
  }
  function pullEnd(event: TouchEvent) {
    const far = Number(follow?.currentTime ?? 0) >= PULL_CLOSE_PX;
    const on = pull?.on;
    pull = null;
    follow?.cancel();
    follow = null;
    if (on && far && event.type === "touchend") done();
  }

  const { signal } = stop;
  win.addEventListener(
    "resize",
    () => {
      if (win.innerWidth !== width) settle();
      width = win.innerWidth;
    },
    { signal },
  );
  doc.addEventListener("focusin", focusMoved, { signal });
  doc.addEventListener("visibilitychange", settle, { signal });
  doc.addEventListener("pointerdown", pressed, { capture: true, signal });
  doc.addEventListener("pointerup", released, { capture: true, signal });
  doc.addEventListener("pointercancel", released, { capture: true, signal });
  chat.addEventListener("click", tapped, { signal });
  composer.addEventListener("touchstart", pullStart, { passive: true, signal });
  composer.addEventListener("touchmove", pullMove, { passive: false, signal });
  composer.addEventListener("touchend", pullEnd, { signal });
  composer.addEventListener("touchcancel", pullEnd, { signal });
  function end() {
    stop.abort();
    watcher.disconnect();
    win.clearTimeout(down);
    follow?.cancel();
    follow = null;
  }
  return end;
}

/** The field of a conversation, always on screen: the same ways only take its focus, and with it the keyboard. */
export function leaveField({
  composer,
  chat,
}: {
  composer: HTMLElement;
  chat: HTMLElement;
}) {
  const doc = composer.ownerDocument;
  let end: (() => void) | undefined;
  const watch = () => {
    end?.();
    const field = doc.activeElement;
    end =
      field instanceof HTMLTextAreaElement && composer.contains(field)
        ? closeField({ composer, chat, close: () => field.blur() })
        : undefined;
  };
  watch();
  composer.addEventListener("focusin", watch);
  composer.addEventListener("focusout", watch);
  return () => {
    composer.removeEventListener("focusin", watch);
    composer.removeEventListener("focusout", watch);
    end?.();
  };
}
