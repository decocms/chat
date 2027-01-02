<script lang="ts">
  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { studioType } from "../../lib/components/type";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { cn } from "../../lib/studio/cn";
  import type { HomeLanguage } from "../home/copy";
  import AccountRow from "./AccountRow.svelte";
  import type { AppNavigationSession } from "./controller";
  import { closeWhatIsGone } from "./gone.svelte";
  import NavigationDialogs from "./dialogs/NavigationDialogs.svelte";
  import FolderMenu from "./FolderMenu.svelte";
  import PhonePlace from "./PhonePlace.svelte";
  import RailFoot from "./rail/RailFoot.svelte";
  import RailFreshDms from "./rail/RailFreshDms.svelte";
  import RailHome from "./rail/RailHome.svelte";
  import RailRooms from "./rail/RailRooms.svelte";
  import { createUnfolded } from "./rail/unfolded.svelte";
  import { railNames } from "./railNames";
  import RoomMenu from "./RoomMenu.svelte";
  import { listenForShortcuts } from "./shortcuts.svelte";
  import UnknownPeople from "./UnknownPeople.svelte";
  /** The app's bar: a computer's rail (the cube, your rooms and folders, the foot with you) or a phone's top row, and
   *  what opens from it: the rooms' and folders' menus, the search and the rooms' dialogs. */
  const props: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    onreload?: () => void;
    inRoom?: boolean;
    noticeOverPhoneBar?: boolean;
    /** A computer's Inbox, a thread open beside its list: the place is the Inbox, not the thread's room (Pamela,
     *  deco.chat thread a2bc8406, mock "sidebar-box"). */
    inInbox?: boolean;
    /** Settings is open: your face at the rail's foot reads as the current page. */
    accountCurrent?: boolean;
    /** Phones: the bar is only this back (Settings, Gimenes #4068). */
    onback?: () => void;
    /** Desktop: the rooms you starred, right under the cube (application/PinnedRooms). */
    pinned?: Snippet;
    /** Not shown yet (the welcome's first run, AppShell): out of the Tab order and the screen reader's tree too. */
    away?: boolean;
    /** Public-code transport seam; owners and canonical records are never supplied by the loader. */
    loadDialogs?: () => Promise<
      typeof import("./AppNavigationDialogs.svelte").default
    >;
  } = $props();
  const {
    personal: { state: personal },
    state: nav,
    rooms: { state: mutations },
  } = $derived(props.controller);
  const me = $derived(personal.current.me);
  // A phone does not build the desktop rail. This component still owns its dialogs and shortcuts.
  const phone = new MediaQuery(MOBILE_QUERY);
  const desktop = () => !phone.current;
  // The rail with names (railNames.ts, the deco.chat app's ⌘⇧D): a computer only; a phone's bar does not change.
  const named = $derived(railNames.current && desktop());
  // Kept here, so a window that is narrow for a moment does not fold the rooms again.
  const unfolded = createUnfolded();
  let homeButton = $state.raw<HTMLButtonElement | null>(null),
    phoneButton = $state.raw<HTMLElement | null>(null);
  closeWhatIsGone(() => ({
    controller: props.controller,
    books: me?.books,
    nav: nav.current,
    mutations: mutations.current,
  }));
  listenForShortcuts(() => ({
    controller: props.controller,
    ready: !!me,
    rail: desktop() && !props.away,
  }));
  const fallback = () => {
    if (desktop()) return homeButton;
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
  {#if desktop()}<RailHome
      bind:ref={homeButton}
      controller={props.controller}
      lang={props.lang}
      {named}
      inInbox={props.inInbox ?? false}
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
      lang={props.lang}
      {named}
    />{/if}
  <PhonePlace
    bind:ref={phoneButton}
    controller={props.controller}
    lang={props.lang}
    onback={props.onback}
  />
  {#if desktop()}<RailRooms
      controller={props.controller}
      lang={props.lang}
      {named}
      inInbox={props.inInbox ?? false}
      {unfolded}
    />{/if}
  <!-- The rail with names (Pamela's mock "rail-open", thread 1cc52090; the deco.chat app's option B, chat-desktop
    #464): you are a row (face, name, "Online", ›) over the foot, and the foot is one row of buttons with ◧ at its end,
    their tooltips above them. Only the icons: the column, ◧ last, then you. -->
  {#if named && me}<span
      aria-hidden="true"
      class="h-px w-full shrink-0 bg-sidebar-border max-md:hidden"
    ></span>
    <div data-rail-account class="flex shrink-0 max-md:hidden">
      <AccountRow {me} rail current={props.accountCurrent} />
    </div>{/if}
  <RailFoot
    controller={props.controller}
    lang={props.lang}
    {named}
    desktop={desktop()}
    phoneBack={!!props.onback}
  />
  {#if me}<!-- You, at the foot of the rail on a computer (in a room too: the sidebar's user center no longer
       has you), with the online dot; a click opens Settings. A phone's bar has you after search and +. -->
    {#if desktop() && !named}<span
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
      <AccountRow {me} row={false} rail current={props.accountCurrent} />
    </div>{/if}
</div>
<RoomMenu controller={props.controller} lang={props.lang} />
<FolderMenu controller={props.controller} lang={props.lang} />
<NavigationDialogs
  controller={props.controller}
  lang={props.lang}
  loadDialogs={props.loadDialogs}
  {fallback}
/>
<UnknownPeople
  controller={props.controller}
  lang={props.lang}
  overPhoneBar={props.noticeOverPhoneBar}
/>

<!-- A new version waits in the user center (UpdateRow), over your account, not over the chat box. -->
