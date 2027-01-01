/** ← → Home End move between the tabs, and open the one they get to. */
export function moveTab(event: KeyboardEvent) {
  const list = event.currentTarget;
  if (!(list instanceof HTMLElement) || !list.isConnected) return;
  const tabs = [
    ...list.querySelectorAll<HTMLButtonElement>("button[data-document-pane]"),
  ];
  const at = tabs.findIndex((tab) => tab === document.activeElement);
  const to: Record<string, number> = {
    ArrowRight: (at + 1) % tabs.length,
    ArrowLeft: (at - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  const next = to[event.key];
  if (next === undefined) return;
  event.preventDefault();
  tabs[next]?.focus();
  tabs[next]?.click();
}
