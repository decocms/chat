import { untrack } from "svelte";
import type { AppNavigationSession } from "./controller";
import { isRailNamesShortcut, railNames } from "./railNames";

/** ⌘K opens or closes the search dialog; ⌘⇧D shows or hides the rooms' names. They work from anywhere in the app. */
export function listenForShortcuts(
  now: () => {
    controller: AppNavigationSession;
    /** Your account is here: without it there is nothing to search. */
    ready: boolean;
    /** The rail is on screen, so its names can show or hide. */
    rail: boolean;
  },
) {
  const shortcut = (event: KeyboardEvent) => {
    const { controller, ready, rail } = now();
    if (isRailNamesShortcut(event) && rail) {
      event.preventDefault();
      railNames.toggle("keys");
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "k" &&
      ready
    ) {
      event.preventDefault();
      const focused = document.activeElement;
      controller.toggleSearch(
        focused instanceof HTMLElement ? focused : undefined,
      );
    }
  };
  const listen = () => {
    document.addEventListener("keydown", shortcut);
    return () => {
      now().controller.pageLeft();
      document.removeEventListener("keydown", shortcut);
    };
  };
  $effect(() => untrack(listen));
}
