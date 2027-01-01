const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 8;

type Press = { timer: ReturnType<typeof setTimeout>; x: number; y: number };

/** The DOM id of a row's menu, for the focus after it opens. */
export const pinMenuId = (roomId: string, id: string) =>
  `pin-menu-${roomId}-${id}`;

function showMenu(element: HTMLElement, x: number, y: number) {
  element.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
}

/**
 * The rows' one menu: right-click (bits-ui), a ~500ms touch long press, or Shift+F10 / the ContextMenu key.
 * Every route ends in one contextmenu event on the row, so bits-ui positions and opens it the same way.
 */
export function createRowMenu(interactive: () => boolean) {
  let openPin = $state.raw<string | null>(null);
  let keyboardMenu = false;
  let press: Press | null = null;
  // A long press that opened the menu must not also count as a tap on the row when the finger lifts.
  let swallowClick = false;
  // Pressing another row only dismisses an open menu (like a native one); the press is not also a click on it.
  let dismissedAt = -Infinity;

  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  function startPress(event: PointerEvent, id: string) {
    swallowClick = false;
    cancelPress();
    if (event.pointerType === "mouse" || !interactive()) return;
    const element = event.currentTarget as HTMLElement;
    const { clientX: x, clientY: y } = event;
    const open = () => {
      press = null;
      if (!element.isConnected || openPin === id) return;
      swallowClick = true;
      showMenu(element, x, y);
    };
    press = { x, y, timer: setTimeout(open, LONG_PRESS_MS) };
  }
  function movePress(event: PointerEvent) {
    if (
      press &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) >
        LONG_PRESS_SLOP
    )
      cancelPress();
  }
  function openFromKeys(event: KeyboardEvent, menuOnly: boolean) {
    if (
      !(event.key === "F10" && event.shiftKey) &&
      event.key !== "ContextMenu" &&
      !(menuOnly && (event.key === "Enter" || event.key === " "))
    )
      return;
    event.preventDefault();
    if (!interactive()) return;
    const element = event.currentTarget as HTMLElement;
    const rect = element.getBoundingClientRect();
    keyboardMenu = true;
    showMenu(element, rect.left + 12, rect.bottom);
  }
  function openFromContext(
    event: MouseEvent,
    open: ((event: MouseEvent) => void) | undefined,
  ) {
    // A row left over from a closed session (whose disabled flag may lag) opens nothing.
    if (!interactive()) {
      cancelPress();
      event.preventDefault();
      return;
    }
    // A platform long press (Android) also fires contextmenu; one menu, and no tap after it.
    if (press) swallowClick = true;
    cancelPress();
    // Right-clicking another row moves the menu there; no click to swallow.
    dismissedAt = -Infinity;
    if (event.isTrusted) keyboardMenu = false;
    open?.(event);
  }

  return {
    isOpen: (id: string) => openPin === id,
    setOpen(id: string, open: boolean) {
      if (open) openPin = id;
      else if (openPin === id) openPin = null;
    },
    /** The row's props: bits-ui's trigger props with this menu's own press and keys. */
    trigger(
      props: Record<string, unknown>,
      row: { id: string; hintId: string; menuOnly: boolean },
    ) {
      // bits-ui's own touch handling waits 700ms and cancels on any jitter; this row uses its own.
      const {
        onpointerdown: _down,
        onpointermove: _move,
        onpointerup: _up,
        onpointercancel: _cancel,
        ...rest
      } = props;
      const { id, hintId, menuOnly } = row;
      return {
        ...rest,
        tabindex: 0,
        "aria-keyshortcuts": "Shift+F10",
        "aria-describedby": hintId,
        // A row whose only action is its menu (a broken target) is a menu button: Enter and Space open it too.
        ...(menuOnly
          ? { role: "button", "aria-haspopup": "menu" as const }
          : {}),
        onpointerdown: (event: PointerEvent) => startPress(event, id),
        onpointermove: movePress,
        onpointerup: cancelPress,
        onpointercancel: cancelPress,
        onkeydown: (event: KeyboardEvent) => openFromKeys(event, menuOnly),
        oncontextmenu: (event: MouseEvent) =>
          openFromContext(
            event,
            rest.oncontextmenu as ((event: MouseEvent) => void) | undefined,
          ),
      };
    },
    dismissedOutside(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-pins] [data-pin-id]")
      )
        dismissedAt = performance.now();
    },
    /** The click that ends a press which opened or closed the menu is not a click on the row. */
    swallowPressClick(event: MouseEvent) {
      // Keyboard activation (Enter/Space) is never the end of a press.
      if (event.detail === 0) return;
      if (swallowClick) {
        // The finger lifting after a long press: keep the menu it just opened.
        swallowClick = false;
        event.preventDefault();
        return;
      }
      // A mouse press dismissed the menu just before this click; a tap dismisses here, on the click
      // (bits-ui would skip its own dismissal for a click whose default is prevented).
      if (openPin === null && performance.now() - dismissedAt >= 1000) return;
      openPin = null;
      dismissedAt = -Infinity;
      event.preventDefault();
    },
    focusFirstItem(event: Event, menuId: string) {
      // Opened from the keyboard: start on the first item, like a menu button.
      if (!keyboardMenu) return;
      keyboardMenu = false;
      const first = document
        .getElementById(menuId)
        ?.querySelector<HTMLElement>("[role=menuitem]:not([data-disabled])");
      if (!first) return;
      event.preventDefault();
      first.focus();
    },
    dispose: cancelPress,
  };
}

export type RowMenu = ReturnType<typeof createRowMenu>;
