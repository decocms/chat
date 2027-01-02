import { untrack } from "svelte";
import type { ApplicationRoute } from "../../app-navigation/router";
import type { AccountSession } from "../../account/session";
import type { ApplicationInbox } from "../inbox";
import type { ShellAccount } from "./account.svelte";
import type { ShellPages } from "./pages";
import type { ShellPlace } from "./place.svelte";

/** What the open page needs while it is open: the Inbox's list, its code, and the account's session. */
export function holdPages(now: {
  place: ShellPlace;
  account: ShellAccount;
  pages: ShellPages;
  inbox: ApplicationInbox;
  settings: AccountSession;
  /** The Inbox's list is open (inbox.ts `binding`). */
  inboxOpen: () => boolean;
  /** The page on screen, or kept under it, draws the Inbox's list. */
  listsInbox: () => boolean;
  /** The same for any page: the Inbox stays open across them (inbox.ts `page`). */
  listsInboxOn: (route: ApplicationRoute) => boolean;
}) {
  const { place, account, pages, inbox, settings } = now;
  // The page owns the Inbox while it's open: a route change closes it (inbox.ts), this opens it again.
  const openInbox = () => inbox.open(undefined, now.listsInboxOn);
  $effect(() => {
    if (
      now.listsInbox() &&
      place.running &&
      account.signedIn &&
      !now.inboxOpen()
    )
      untrack(openInbox);
  });
  $effect(() => {
    if (!place.running) return;
    if (place.homeInbox) void pages.homeInbox.ensure();
    else if (place.kind === "home") void pages.home.ensure();
    if (place.kind === "archived") void pages.archived.ensure();
    if (place.kind === "settings") void pages.settings.ensure();
  });
  // The settings page owns the account session while it's open (a page now, not a sheet).
  $effect(() => {
    const here = place.settings && !place.denied,
      { open } = settings.state.current;
    if (here && account.signedIn && !open) untrack(() => settings.open());
    else if (!here && open) untrack(() => settings.close());
  });
}
