import {
  keptPhoneTab,
  SMART_TAB_KEY,
  type PhoneTab,
} from "../../home/PhoneTabs.svelte";
import type { ShellPlace } from "./place.svelte";

/**
 * The smart Inbox on a phone (approved mock v5, from Pamela's "uma navegação", #1225): one bar at the foot of the home
 * and of the smart Inbox, Inbox · Threads · Salas · DMs. Inbox is the smart Inbox's room; Threads, Salas (your rooms)
 * and DMs (your DMs and groups: Dex, 05315d44; Gimenes, df22340d msg 3438) are the home's lists (HomePanel `smartTab`),
 * the last one picked kept in this browser; Threads before any pick.
 */
export class PhoneNav {
  #place: ShellPlace;
  #phone: () => boolean;
  #floats: () => boolean;
  #to: { current: () => boolean; home: () => void };
  tab = $state<Exclude<PhoneTab, "inbox">>(keptPhoneTab());
  constructor(
    place: ShellPlace,
    phone: () => boolean,
    /** The room has its own floating bar (RoomScene), for the people who have it. */
    floats: () => boolean,
    to: { current: () => boolean; home: () => void },
  ) {
    this.#place = place;
    this.#phone = phone;
    this.#floats = floats;
    this.#to = to;
  }
  /** The bar is on this page. */
  readonly shown = $derived.by(
    () =>
      this.#phone() &&
      !this.#place.denied &&
      (this.#place.kind === "home" ||
        (this.#place.smartMain && !this.#floats())),
  );
  readonly selected = $derived.by<PhoneTab>(() =>
    this.#place.smartMain || this.tab === "threads" ? "inbox" : this.tab,
  );
  pick = (tab: PhoneTab) => {
    if (!this.#to.current()) return;
    // Inbox is the threads for you with "chat" pinned on top (Escada, Gui 2026-12-27; the old Threads tab).
    this.tab = tab === "inbox" ? "threads" : tab;
    try {
      localStorage.setItem(SMART_TAB_KEY, this.tab);
    } catch {
      /* No storage: the tab resets on the next load. */
    }
    if (this.#place.kind !== "home") this.#to.home();
    else scrollTo({ top: 0 });
  };
  toInbox = () => this.pick("inbox");
}
