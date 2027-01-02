import {
  isLauncherShortcut,
  openNewThread,
} from "../../app-navigation/newThreadLauncher";
import { macKeys } from "../../app-navigation/shortcut";
import { historyStep } from "../../navigation/historyKeys";
import type { BrowserApplicationServices } from "../browser";
import type { ApplicationShellEffects } from "../shellTypes";

/** A plain click on a link of the app, which the app opens itself: not a new tab, not a download. */
const opensHere = (event: MouseEvent, anchor: HTMLAnchorElement) =>
  anchor.isConnected &&
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  !event.altKey &&
  (!anchor.target || anchor.target === "_self") &&
  !anchor.hasAttribute("download");

/** What the frame hears from the document while it is there: the theme, the app's links, and the keys that work on any
 *  page. Then the services start. Returns what ends the listening. */
export function listenToPage(
  services: BrowserApplicationServices,
  effects: ApplicationShellEffects,
  on: {
    current: () => boolean;
    theme: () => void;
    /** "Nova thread" is open already. */
    launching: () => boolean;
  },
) {
  effects.documentLanguage(services.language);
  const stopTheme = effects.listenTheme(on.theme);
  const stopNavigation = effects.listenNavigation((event, anchor) => {
    if (!on.current() || !opensHere(event, anchor)) return;
    event.preventDefault();
    services.actions.navigate(anchor.href);
  });
  // ⌥⌘N (Ctrl+Alt+N): "Nova thread" from anywhere, with the room picker (the room on screen first).
  const newThreadKey = (event: KeyboardEvent) => {
    if (
      !on.current() ||
      !services.personal.peek() ||
      event.defaultPrevented ||
      !isLauncherShortcut(event, macKeys)
    )
      return;
    event.preventDefault();
    if (!on.launching()) openNewThread({ mode: "inbox" });
  };
  // ⌘[ / ⌘] on a Mac: the history's Back and Forward (Alt+← / Alt+→ stay the browser's).
  const historyKey = (event: KeyboardEvent) => {
    const step = on.current() ? historyStep(event, macKeys) : null;
    if (!step) return;
    event.preventDefault();
    if (step < 0) history.back();
    else history.forward();
  };
  document.addEventListener("keydown", newThreadKey);
  document.addEventListener("keydown", historyKey);
  services.start();
  return () => {
    stopTheme();
    stopNavigation();
    document.removeEventListener("keydown", newThreadKey);
    document.removeEventListener("keydown", historyKey);
  };
}
