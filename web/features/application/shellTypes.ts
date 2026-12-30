import type { BrowserApplicationServices } from "./browser";
import type { ApplicationLanguage } from "./copy";
export type ApplicationTheme = "auto" | "light" | "dark";
/** A room has no Inbox of its own: the Inbox is global (`/?inbox`). */
export type ApplicationRoomPresentation = {
  services: BrowserApplicationServices;
  /** A room drawn beside the Home's list (`?inbox=1` on a computer): its header gets the room's name (no ✕: Esc closes it, Gimenes msg 3100), its
   *  title links to the thread in the room, and marking its thread done here moves the list on (HomeDesk). */
  list?: ApplicationRoomList;
  /** The phone's foot bar: the home on its Inbox tab. */
  oninbox?(): void;
};
export type ApplicationRoomList = {
  /** A click on the thread's title: the thread in the room, without the list. */
  onroom(): void;
  /** Esc (HomeDesk): back to the list with nothing open. */
  onclose(): void;
  /** The open thread was marked done here (its status control, ⌘⇧E): its row goes and the next one opens. */
  ondone(thread: string): void;
};
/** Browser presentation effects; account/transport ownership remains in services. */
export type ApplicationShellEffects = {
  origin: string;
  theme(): ApplicationTheme;
  setTheme(theme: ApplicationTheme): void;
  setLanguage(language: ApplicationLanguage): void;
  documentLanguage(language: ApplicationLanguage): void;
  listenTheme(callback: () => void): () => void;
  listenNavigation(
    callback: (event: MouseEvent, anchor: HTMLAnchorElement) => void,
  ): () => void;
  /** The browser's back: the page this app showed before. */
  back(): void;
};
