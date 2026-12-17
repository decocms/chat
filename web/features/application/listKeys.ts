// The keys of the sidebar's list on a computer (SmartSidebar's pane: Pra você's rows or the DMs' links), on the
// Home's list page (HomeDesk) and in the smart Inbox's room (AppShell), where `/` lands. j/k (or ↓/↑) move, o opens
// the focused row, Alt+↓ / Alt+↑ open the next / previous row from anywhere on the page, the composer too (Viktor: a
// keyboard user works the list with you).

export function editable(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      !!target.closest('[role="dialog"], [role="menu"]'))
  );
}

/** The rows of the sidebar's list in view (SmartSidebar's pane): the DMs' links or Pra você's rows. */
export const visibleRows = () => [
  ...document.querySelectorAll<HTMLElement>(
    "[data-home-pane][data-active] :is([data-dm] > a, [data-thread-inbox-row])",
  ),
];

/** Alt+↓ / Alt+↑: the row after (or before) the open one opens, wherever the focus is (the composer too). */
export function stepKey(event: KeyboardEvent) {
  if (
    !event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    (event.key !== "ArrowDown" && event.key !== "ArrowUp") ||
    document.querySelector('[role="dialog"], [role="menu"]')
  )
    return false;
  const items = visibleRows();
  if (!items.length) return false;
  const at = items.findIndex(
    (row) => row.getAttribute("aria-current") === "page",
  );
  const down = event.key === "ArrowDown";
  const next =
    at < 0 ? items[down ? 0 : items.length - 1] : items[at + (down ? 1 : -1)];
  event.preventDefault();
  if (!next) return true;
  next.scrollIntoView({ block: "nearest" });
  next.click();
  return true;
}

/** j/k (or ↓/↑) move the focus in the list, o opens the focused row. Not while you type or a menu is open. */
export function moveKey(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    editable(event.target)
  )
    return;
  if (!["j", "k", "ArrowDown", "ArrowUp", "o"].includes(event.key)) return;
  const items = visibleRows();
  if (!items.length) return;
  const focused = items.findIndex((row) => row === document.activeElement);
  const at =
    focused >= 0
      ? focused
      : items.findIndex((row) => row.getAttribute("aria-current") === "page");
  if (event.key === "o") {
    if (focused < 0) return;
    event.preventDefault();
    items[focused]!.click();
    return;
  }
  const down = event.key === "j" || event.key === "ArrowDown";
  const next =
    items[
      Math.max(0, Math.min(items.length - 1, at < 0 ? 0 : at + (down ? 1 : -1)))
    ];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.scrollIntoView({ block: "nearest" });
}
