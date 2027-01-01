import { untrack } from "svelte";
import type { MeResult } from "../../../shared/schemas";
import type { RoomsSession } from "../rooms/session";
import type { AppNavigationSession } from "./controller";
import { isRailNamesShortcut, railNames } from "./railNames";

type StoreValue<T> = T extends {
  subscribe(run: (value: infer V) => void, ...rest: never[]): unknown;
}
  ? V
  : never;
export type NavigationState = StoreValue<AppNavigationSession["state"]>;

/** What the bar's effects read, always the value of now. */
type Bar = {
  readonly controller: AppNavigationSession;
  readonly me: MeResult | null;
  readonly nav: NavigationState;
  readonly mutations: StoreValue<RoomsSession["state"]>;
  readonly desktop: boolean;
  /** Not shown yet: its own shortcut is off. */
  readonly away: boolean;
};

/** Closes the menu or the dialog of a room that you no longer have, and the edit dialog once its new name is saved. */
function closeWhatIsGone(bar: Bar) {
  const roomOf = (id: string) => bar.me?.books.find((room) => room.id === id);
  const gone = (id: string | null) => !!id && !roomOf(id);
  const renamed = (id: string) => {
    const room = roomOf(id);
    return (
      !!room &&
      bar.nav.renameSubmitted &&
      !bar.mutations.pending[`rename:${id}`] &&
      !bar.mutations.issues[`rename:${id}`] &&
      room.title === bar.nav.renameDraft.trim()
    );
  };
  $effect(() => {
    const { menu, archiveId, leaveId, deleteId, renameId } = bar.nav;
    if (menu && gone(menu.id)) bar.controller.closeMenu();
    if ([archiveId, leaveId, deleteId, renameId].some(gone))
      bar.controller.closeSettings();
    if (renameId && renamed(renameId)) bar.controller.closeSettings();
  });
}

/** ⌘K opens or closes the search dialog; ⌘⇧D shows or hides the rooms' names. They work from anywhere in the app. */
function listenForShortcuts(bar: Bar) {
  const shortcut = (event: KeyboardEvent) => {
    if (isRailNamesShortcut(event) && bar.desktop && !bar.away) {
      event.preventDefault();
      railNames.toggle("keys");
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "k" &&
      bar.me
    ) {
      event.preventDefault();
      const focused = document.activeElement;
      bar.controller.toggleSearch(
        focused instanceof HTMLElement ? focused : undefined,
      );
    }
  };
  const listen = () => {
    document.addEventListener("keydown", shortcut);
    return () => {
      bar.controller.pageLeft();
      document.removeEventListener("keydown", shortcut);
    };
  };
  $effect(() => untrack(listen));
}

/** The bar at work: it follows your rooms and the keys, and closes what it opened when it leaves the page. */
export function runBar(bar: Bar, presentation: { dispose(): void }) {
  const leave = () => {
    presentation.dispose();
    bar.controller.pageLeft();
  };
  closeWhatIsGone(bar);
  $effect(() => leave);
  listenForShortcuts(bar);
}
