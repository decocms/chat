<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { studioType } from "../../lib/components/type";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { cn } from "../../lib/studio/cn";
  import { roomsOnly, switcherDms } from "../home/model";
  import AccountRow from "./AccountRow.svelte";
  import { runBar } from "./barEffects.svelte";
  import FolderMenu from "./FolderMenu.svelte";
  import NavigationDialogs from "./NavigationDialogs.svelte";
  import PhonePlace from "./PhonePlace.svelte";
  import { createNavigationPresentation } from "./presentation";
  import { createUnfolded } from "./rail.svelte";
  import RailFoot from "./RailFoot.svelte";
  import RailFreshDms from "./RailFreshDms.svelte";
  import RailHome from "./RailHome.svelte";
  import RailRooms from "./RailRooms.svelte";
  import { railNames } from "./railNames";
  import RoomMenu from "./RoomMenu.svelte";
  import RoomSwitcher from "./RoomSwitcher.svelte";
  import type { AppNavigationProps } from "./types";
  import UnknownPeople from "./UnknownPeople.svelte";
  /** The app's bar: a computer's rail (the cube, your rooms and folders, the foot with you) or a phone's top row, and
   *  what opens from it: the rooms' and folders' menus, the search and the rooms' dialogs. */
  const props: AppNavigationProps = $props();
  const {
    state: nav,
    personal: { state: personal, facts },
    rooms: { state: mutations },
  } = $derived(props.controller);
  // A phone does not build the desktop rail. This component still owns its dialogs and shortcuts.
  const phone = new MediaQuery(MOBILE_QUERY);
  const bar = {
    get controller() {
      return props.controller;
    },
    get account() {
      return $personal;
    },
    get me() {
      return bar.account.me;
    },
    get facts() {
      return $facts;
    },
    get nav() {
      return $nav;
    },
    get mutations() {
      return $mutations;
    },
    get desktop() {
      return !phone.current;
    },
    get away() {
      return props.away ?? false;
    },
  };
  // The rail with names (railNames.ts, the deco.chat app's ⌘⇧D): a computer only; a phone's bar does not change.
  const named = $derived($railNames && bar.desktop);
  const loadDialogs = () =>
    import("./AppNavigationDialogs.svelte").then((module) => module.default);
  const presentation = untrack(() =>
    createNavigationPresentation(
      props.controller,
      props.loadDialogs ?? loadDialogs,
    ),
  );
  const unfolded = createUnfolded();
  let homeButton = $state.raw<HTMLButtonElement | null>(null),
    phoneButton = $state.raw<HTMLElement | null>(null),
    // Phones: the bar is avatar · "Home ▾" · search · +; the ▾ opens every room.
    switcher = $state(false);
  runBar(bar, presentation);
  const fallback = () => {
    if (bar.desktop) return homeButton;
    return props.inRoom || props.away ? null : phoneButton;
  };
</script>

<div
  data-view="room-navigation"
  data-app-navigation
  inert={props.away ?? false}
  class={cn(
    studioType,
    "col-start-1 row-start-1 min-h-0 min-w-0 w-full items-center gap-2 bg-sidebar px-3 py-2 text-sm text-sidebar-foreground sticky top-0 z-40 md:flex md:h-dvh md:flex-col md:px-2 md:pt-2 md:pb-3",
    props.inRoom ? "hidden" : "flex flex-row",
    named && "md:items-stretch",
    // A phone's list of conversations draws its own bar (HomePanel), like a chat app's.
    "max-md:group-has-[[data-home-layout=chats]]/shell:hidden",
  )}
>
  {#if bar.desktop}<RailHome
      bind:ref={homeButton}
      callbacks={props.controller.callbacks}
      lang={props.lang}
      facts={bar.facts}
      me={bar.me}
      now={bar.account.now}
      roomId={props.inInbox ? null : bar.nav.roomId}
      {named}
    />
    {@render props.pinned?.()}
    <span
      aria-hidden="true"
      class={cn(
        "h-6 w-px shrink-0 bg-border max-md:hidden md:-mb-1.5 md:h-px",
        named ? "md:w-full" : "md:w-9",
      )}
    ></span>
    <RailFreshDms
      controller={props.controller}
      me={bar.me}
      facts={bar.facts}
      roomId={bar.nav.roomId}
      lang={props.lang}
      {named}
    />{/if}
  <PhonePlace
    bind:ref={phoneButton}
    bind:switcher
    lang={props.lang}
    onback={props.onback}
  />
  {#if bar.desktop}<RailRooms
      controller={props.controller}
      lang={props.lang}
      me={bar.me}
      now={bar.account.now}
      facts={bar.facts}
      nav={bar.nav}
      {unfolded}
      inInbox={props.inInbox ?? false}
      {named}
    />{/if}
  <!-- The rail with names (Pamela's mock "rail-open", thread 1cc52090; the deco.chat app's option B, chat-desktop
    #464): you are a row (face, name, "Online", ›) over the foot, and the foot is one row of buttons with ◧ at its end,
    their tooltips above them. Only the icons: the column, ◧ last, then you. -->
  {#if named && bar.me}<span
      aria-hidden="true"
      class="h-px w-full shrink-0 bg-sidebar-border max-md:hidden"
    ></span>
    <div data-rail-account class="flex shrink-0 max-md:hidden">
      <AccountRow me={bar.me} rail current={props.accountCurrent} />
    </div>{/if}
  <RailFoot
    controller={props.controller}
    lang={props.lang}
    email={bar.me?.email ?? null}
    {named}
    desktop={bar.desktop}
    phoneBack={!!props.onback}
  />
  {#if bar.me}<!-- You, at the foot of the rail on a computer (in a room too: the sidebar's user center no longer
       has you), with the online dot; a click opens Settings. A phone's bar has you after search and +. -->
    {#if bar.desktop && !named}<span
        aria-hidden="true"
        class="h-6 w-px shrink-0 bg-sidebar-border max-md:hidden md:h-px md:w-6"
      ></span>{/if}
    <div
      data-rail-account={named ? undefined : ""}
      class={cn(
        "flex shrink-0",
        props.onback && "max-md:hidden",
        named && "md:hidden",
      )}
    >
      <AccountRow me={bar.me} row={false} rail current={props.accountCurrent} />
    </div>
    <RoomSwitcher
      bind:open={switcher}
      rooms={roomsOnly(bar.me.books)}
      dms={switcherDms(bar.me)}
      facts={bar.facts}
      now={bar.account.now}
      current={bar.nav.roomId}
      lang={props.lang}
      onhome={props.controller.callbacks.home}
      onnavigate={props.controller.callbacks.navigate}
    />{/if}
</div>
<RoomMenu controller={props.controller} lang={props.lang} />
<FolderMenu controller={props.controller} lang={props.lang} />
<NavigationDialogs
  controller={props.controller}
  lang={props.lang}
  {presentation}
  {fallback}
/>
<UnknownPeople
  controller={props.controller}
  lang={props.lang}
  roomId={bar.nav.roomId}
/>

<!-- A new version waits in the user center (UpdateRow), over your account, not over the chat box. -->
