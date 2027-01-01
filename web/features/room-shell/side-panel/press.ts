import type { SidePanelBar } from "../sidePanel";

/** A key, a mouse, or another pointer. */
export type PressWay = Parameters<SidePanelBar["onclosepanel"]>[1];
/** How a button was pressed: a click with no pointer (Enter, Space) has detail 0. */
function pressWay(event: MouseEvent): PressWay {
  if (event.detail === 0) return "keyboard";
  return (event as MouseEvent & { pointerType?: string }).pointerType ===
    "mouse"
    ? "mouse"
    : "pointer";
}
/** A click on a button that is still in the page: a click that comes after it left does nothing. */
export const onPress =
  (act: (from: HTMLElement, by: PressWay) => void) => (event: MouseEvent) => {
    const from = event.currentTarget as HTMLElement;
    if (from.isConnected) act(from, pressWay(event));
  };
