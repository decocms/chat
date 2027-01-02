<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { badge } from "../../../shared/state/select";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import { homeText } from "../home/copy";
  import { setFaviconBadge } from "../notifications/favicon";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import type { BrowserApplicationServices } from "./browser";
  import HomeDesk from "./HomeDesk.svelte";
  import type { ApplicationInbox } from "./inbox";
  import PhoneInboxPage from "./PhoneInboxPage.svelte";
  import type { ApplicationRoomList } from "./shellTypes";
  /**
   * The home's page (`/` and `/?inbox` on a desktop, `/?inbox` on a phone): your Inbox for all rooms, the threads
   * that are for you (ThreadInbox: the room sidebar's rows, with the room's name). It has no room, so it has no
   * scope. On a desktop the list is in the app's sidebar (InboxNav, Gimenes's Inbox v3) and this page is what is
   * beside it (HomeDesk): the thread you opened, or, with none open, the smart Inbox opening (`/` lands there) (the room itself, `room`). On a phone this page
   * is the list, and a tap opens the thread in its room, which reads it; inbox zero is the reward: the agent's cube
   * and "All caught up".
   */
  let {
    owner,
    services,
    room,
    idle,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** On a computer, the room the list opened (AppShell's room view beside the list). */
    room?: Snippet<[ApplicationRoomList]>;
    /** On a computer, what is beside the list with no thread open (AppShell: the smart Inbox opening, or its error). */
    idle?: Snippet;
  } = $props();
  const { inbox, personal, facts, application } = untrack(() => ({
    inbox: owner.state,
    personal: services.personal.state,
    facts: services.personal.facts,
    application: services.state,
  }));
  const lang = () => (services.language === "en" ? "en" : "pt");
  const mobile = new MediaQuery(MOBILE_QUERY);
  // The window's name and the tab's dot carry what waits for you, as on a room (RoomHeader) and the phone's Home.
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  const waiting = $derived(badge(facts.current, "all"));
  $effect(() => setFaviconBadge(waiting > 0));
  const clearBadge = () => setFaviconBadge(false);
  $effect(() => clearBadge);
  const loadFailed = () =>
    application.current.route.kind === "home" &&
    !personal.current.me &&
    !!personal.current.error;
  const readAgain = () => void services.personal.refresh();
</script>

<!-- The room the list opened names the tab itself (RoomHeader). -->
<svelte:head
  >{#if application.current.route.kind !== "room"}<title
      >{tabTitle("", waiting, installed.current)}</title
    >{/if}</svelte:head
>

<div
  data-view="home"
  data-home-inbox
  class="flex h-full min-h-0 min-w-0 flex-col"
>
  {#if !mobile.current}{#if inbox.current.binding}{#key inbox.current.binding}<Snapshot
          value={inbox.current.binding}
          >{#snippet children(binding)}<HomeDesk
              {owner}
              {binding}
              {services}
              {room}
              {idle}
            />{/snippet}</Snapshot
        >{/key}
    {:else if loadFailed()}
      <!-- While your account loads, the shell draws the list's skeleton beside this page (AppShell `deskListLoading`):
           no spinner here. -->
      <div class="m-auto max-w-md p-4">
        <ErrorState
          title={homeText(lang(), "deskLoadFailed")}
          onretry={readAgain}
          retryLabel={homeText(lang(), "retry")}
        />
      </div>
    {/if}
  {:else}<PhoneInboxPage {owner} {services} />{/if}
</div>
