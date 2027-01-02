import { untrack } from "svelte";
import { pillMemory } from "../../list-pills/memory";
import type { SmartSidebarTab } from "../../smart-inbox/SmartSidebar.svelte";
import type { ShellPlace } from "./place.svelte";

/**
 * The smart Inbox's desk on a computer: the sidebar's pill, and the landing.
 *
 * The pill (version B: Pra você, DMs, Não lidas, Esperando você, Abertas) is the last one you picked
 * (list-pills/memory.ts). A thread that a list opened (`?inbox=1`) and `/?inbox` keep that list (Pra você when DMs was
 * picked).
 *
 * A computer's `/` and `/?inbox` with no thread open land in the smart Inbox, as the rail's cube opens it (Pamela,
 * 2026-12-17: `/` drew the old Inbox landing, HomeNotice, "Quarta-feira com N novidades"). In place of that page in the
 * history, so Back does not come back to it. While it opens: a spinner; when it cannot open: why, and a retry. Someone
 * with no rooms yet keeps the Home (its first steps); a phone keeps its list at `/`.
 */
export class SmartDesk {
  #place: ShellPlace;
  #current: () => boolean;
  #open: () => ((replace: boolean) => Promise<void>) | undefined;
  #home: () => void;
  #pick = $state<SmartSidebarTab>(pillMemory.inbox());
  landing = $state<"opening" | "failed" | null>(null);
  constructor(
    place: ShellPlace,
    to: {
      current: () => boolean;
      /** Opens the smart Inbox's room. */
      open: () => ((replace: boolean) => Promise<void>) | undefined;
      home: () => void;
    },
    /** The home's page is the landing's: no welcome in it. */
    free: () => boolean,
    /** Read at each news of the account: a landing that ended with the home still open tries again then. */
    signedIn: () => boolean,
  ) {
    this.#place = place;
    this.#current = to.current;
    this.#open = to.open;
    this.#home = to.home;
    const clear = () => (this.landing = null);
    const begin = () => {
      if (this.landing === null) this.land();
    };
    $effect(() => {
      // Once the session runs (services.start, after this effect's first run): the account's saved copy draws `me`
      // before it, and the landing opened then would find the session idle and fail (#1538).
      if (place.deskLanding && place.running && free() && signedIn())
        untrack(begin);
      else untrack(clear);
    });
  }
  readonly mode = $derived.by<SmartSidebarTab>(() =>
    this.#place.keepsList && this.#pick === "dms" ? "all" : this.#pick,
  );
  pick = (tab: SmartSidebarTab) => {
    if (!this.#current()) return;
    this.#pick = tab;
    pillMemory.saveInbox(tab);
    // Out of a thread that a list opened, or `/?inbox`: the home, with the DMs. A computer's `/` lands in the smart
    // Inbox (`land`), so the DMs are beside it, as the rail's cube opens it (Pamela: not the old Inbox landing).
    if (tab === "dms" && this.#place.keepsList) this.#home();
  };
  land = () => {
    const open = this.#open();
    if (!open || !this.#current()) {
      this.landing = "failed";
      return;
    }
    // Out of `/?inbox` (a thread closed, the last one done): the list stays Pra você.
    if (this.#place.askedInbox) this.#pick = "all";
    this.landing = "opening";
    open(true).then(
      () => {
        if (this.landing === "opening") this.landing = null;
      },
      () => {
        if (this.#current()) this.landing = "failed";
      },
    );
  };
}
