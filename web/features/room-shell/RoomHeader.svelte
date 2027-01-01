<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { badge } from "../../../shared/state/select";
  import Separator from "../../lib/studio/Separator.svelte";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  import {
    leaveSearch,
    roomSearch,
    searchOf,
    searchPlaceholder,
    type SearchFilter,
  } from "../chat/roomSearch";
  import RoomSearchField from "../chat/RoomSearchField.svelte";
  import { setFaviconBadge } from "../notifications/favicon";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { threadsBox } from "../room-layout/threadsBox";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import { isPanelToggleKey } from "./panelViews";
  import { HEADER_CONTAINER } from "./shape";
  import { sidePanelLauncher } from "./sidePanel";
  import { FootBar } from "./top-bar/footBar.svelte";
  import PhoneActions from "./top-bar/PhoneActions.svelte";
  import PhoneBack from "./top-bar/PhoneBack.svelte";
  import PhoneFootBar from "./top-bar/PhoneFootBar.svelte";
  import PhoneTitle from "./top-bar/PhoneTitle.svelte";
  import { HeaderPlace } from "./top-bar/place.svelte";
  import { HeaderSheet } from "./top-bar/sheet.svelte";
  import { HeaderThread } from "./top-bar/thread.svelte";
  import { ThreadsToggle } from "./top-bar/threadsToggle";
  import ThreadStatus from "./top-bar/ThreadStatus.svelte";
  import type { RoomHeaderProps } from "./top-bar/types";
  import WideActions from "./top-bar/WideActions.svelte";
  import WideTitle from "./top-bar/WideTitle.svelte";

  const props: RoomHeaderProps = $props();
  const { facts, geometry, services } = untrack(() => ({
    services: props.presentation.services,
    facts: props.presentation.services.personal.facts,
    geometry: props.layout.state,
  }));
  const layout = $derived($geometry);
  const read = {
    get layout() {
      return layout;
    },
    get listClosed() {
      return $threadsBox;
    },
  };
  const t = (text: string, vars?: Record<string, string | number>) =>
    props.presentation.services.t(text, vars);
  const en = $derived(props.presentation.services.language === "en");
  const lang = $derived(en ? "en" : "pt");
  const words = {
    t,
    get en() {
      return en;
    },
  };
  const place = new HeaderPlace(props, read);
  const sheet = new HeaderSheet(place, read, words);
  const thread = new HeaderThread(props, place);
  const foot = new FootBar(props, sheet);
  const toggle = new ThreadsToggle(
    untrack(() => props.layout),
    place,
    read,
  );
  const waiting = $derived(badge(facts.current, "all"));
  // An installed app's window shows the title only when it starts with the app name (tabTitle).
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  // The tab's icon carries a red dot while the title shows "(n)".
  $effect(() => setFaviconBadge(waiting > 0));
  $effect(() => () => setFaviconBadge(false));
  // The search is this room's: leaving the room ends it.
  $effect(() => () => leaveSearch(props.header.room.id));
  const search = (next: SearchFilter) =>
    roomSearch.set({ room: props.header.room.id, ...next });

  // The room's name in the bar opens the rail's room menu (right-click, long press, Shift+F10; Pamela, mock 4,
  // deco.chat room b1e9be13fb69, thread 13af137f, msg 10221). Not beside the Inbox's list, in a DM or a group.
  const openMenu: OpenRoomMenu = (trigger, point) =>
    props.appNavigation?.controller.openMenu(
      props.header.room.id,
      trigger,
      point,
    );
  const onmenu = $derived(
    props.appNavigation && !props.list && !place.conversation && !place.solo
      ? openMenu
      : undefined,
  );
  // Desktop: the right panel (doc, files, apps, reminders, Equipe) beside the chat. With no pane open, a card beside
  // the chat lists them all (SidePanelCard); with one open, its tabs are at the panel's top (SidePanelTabs). The bar
  // keeps one button that opens and closes the panel (Valls, side panel preview). The panel shut, with items: ◫ opens
  // it where the card does not show.
  const panelShut = $derived(
    !!props.hasPanel && (layout.mobile || !layout.documentVisible),
  );
  // ◫ (or ⌥⌘B) opens the panel with no item picked: on a computer the column shows the launcher (Valls).
  function togglePanel() {
    if (!props.current()) return;
    if (!props.layout.read().documentVisible && !layout.mobile)
      sidePanelLauncher.set(true);
    props.layout.toggleDocument();
  }
  const mac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  function keys(event: KeyboardEvent) {
    if (event.defaultPrevented || !props.current()) return;
    if (thread.doneKey(event, mac) || !isPanelToggleKey(event, mac)) return;
    event.preventDefault();
    togglePanel();
  }
</script>

<svelte:window onkeydown={keys} />
<!-- The tab's name follows the room (the server's <title> only names the first page, in the room's language). -->
<svelte:head
  ><title
    >{tabTitle(place.room.book.title ?? "", waiting, installed.current)}</title
  ></svelte:head
>

<header
  data-room-bar
  data-room-document-toolbar
  hidden={(props.bare && !sheet.searching) || undefined}
  class={[
    // With the phone's bottom bar, the search is the only thing up here: its field, over the results.
    props.bare && (sheet.searching ? "px-4 pt-3 pb-1" : "hidden!"),
    HEADER_CONTAINER,
    "flex min-w-0 flex-1 flex-wrap items-center gap-1 font-sans text-sm text-foreground md:flex-nowrap",
  ]}
>
  <PhoneBack
    {services}
    mobile={layout.mobile}
    thread={place.thread}
    {sheet}
    layout={props.layout}
    hidden={!!props.bare}
    back={props.back}
    current={props.current}
    {t}
  />
  {#if sheet.searching}<RoomSearchField
      value={searchOf($roomSearch, place.room.id)}
      onchange={search}
      members={place.room.members}
      me={place.room.me}
      placeholder={searchPlaceholder(place.room.book, t)}
      vb={props.header.vb}
      focus
      phone
      class="h-11 min-w-0 flex-1 pl-3 md:hidden"
    />{/if}
  <PhoneTitle
    {place}
    {sheet}
    header={props.header}
    agentsOnline={props.agentsOnline ?? 0}
    {onmenu}
    {services}
    {lang}
    {t}
  />
  <WideTitle
    {place}
    {toggle}
    header={props.header}
    drafts={props.drafts}
    list={props.list}
    current={props.current}
    {onmenu}
    {lang}
    {t}
  />
  <!-- Hidden, not gone, during the phone's search: the focus comes back to the magnifier when it closes. -->
  <div
    class={[
      sheet.searching ? "hidden" : "contents",
      "md:flex md:min-w-0 md:shrink md:items-center md:gap-1",
    ]}
  >
    {#if place.epic && !place.soloMain}<ThreadStatus
        epic={place.epic}
        header={props.header}
        list={props.list}
      />{/if}
    {#if props.viewControls}<div
        data-header-view-controls
        class="hidden shrink-0 items-center gap-1 md:flex"
      >
        {@render props.viewControls()}{#if props.tabs}<Separator
            orientation="vertical"
            class="mx-1.5 h-5 data-[orientation=vertical]:h-5"
          />{/if}
      </div>{/if}
    <!-- No search in the bar: a room's and a DM's search is the last button of the sidebar's bar (Gimenes, 2026-12-18). -->
    {#if props.tabs}<WideActions
        bar={props}
        {place}
        {thread}
        {panelShut}
        {togglePanel}
        {t}
      />{/if}
    {#if layout.mobile}<PhoneActions
        bar={props}
        {place}
        {sheet}
        {thread}
        {en}
        {t}
      />{/if}
  </div>
</header>

{#if place.footBar}<PhoneFootBar
    {foot}
    {sheet}
    roomThreads={place.roomThreads}
    panes={props.panes ?? []}
    onPane={props.onPane}
    current={props.current}
    {en}
    {t}
  />{/if}
{#if place.renamable}<ThreadRenameDialog
    bind:open={thread.renaming}
    title={thread.title}
    {t}
    onsave={thread.rename}
  />{/if}
