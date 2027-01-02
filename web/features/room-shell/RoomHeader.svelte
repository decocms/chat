<script lang="ts">
  import { untrack } from "svelte";
  import Separator from "../../lib/studio/Separator.svelte";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  import { macKeys } from "../app-navigation/shortcut";
  import { leaveSearch } from "../chat/roomSearch";
  import { threadsBox } from "../room-layout/threadsBox";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import { HEADER_CONTAINER } from "./shape";
  import { FootBar } from "./top-bar/footBar.svelte";
  import { HeaderNotices } from "./top-bar/notices.svelte";
  import PhoneActions from "./top-bar/PhoneActions.svelte";
  import PhoneBack from "./top-bar/PhoneBack.svelte";
  import PhoneFootBar from "./top-bar/PhoneFootBar.svelte";
  import PhoneSearch from "./top-bar/PhoneSearch.svelte";
  import PhoneTitle from "./top-bar/PhoneTitle.svelte";
  import { HeaderPanel } from "./top-bar/panel";
  import { HeaderPlace } from "./top-bar/place.svelte";
  import { HeaderSheet } from "./top-bar/sheet.svelte";
  import TabName from "./top-bar/TabName.svelte";
  import { HeaderThread } from "./top-bar/thread.svelte";
  import { ThreadsToggle } from "./top-bar/threadsToggle";
  import ThreadStatus from "./top-bar/ThreadStatus.svelte";
  import type { RoomHeaderProps } from "./top-bar/types";
  import WideActions from "./top-bar/WideActions.svelte";
  import WideTitle from "./top-bar/WideTitle.svelte";

  const props: RoomHeaderProps = $props();
  const { geometry, pwa } = untrack(() => ({
    pwa: props.presentation.services.pwa.state,
    geometry: props.layout.state,
  }));
  const layout = $derived($geometry);
  const lang = $derived(
    props.presentation.services.language === "en" ? "en" : "pt",
  );
  const read = {
    get layout() {
      return layout;
    },
    get listClosed() {
      return $threadsBox;
    },
    get en() {
      return lang === "en";
    },
    get pwa() {
      return pwa.current;
    },
  };
  const t = (text: string, vars?: Record<string, string | number>) =>
    props.presentation.services.t(text, vars);
  const place = new HeaderPlace(props, read);
  const sheet = new HeaderSheet(place, read, t);
  const notices = new HeaderNotices(props, read, t);
  const thread = new HeaderThread(props, place);
  const panel = new HeaderPanel(props, read);
  const foot = new FootBar(props, sheet);
  const toggle = new ThreadsToggle(props, place, read);
  // The search is this room's: leaving the room ends it.
  $effect(() => () => leaveSearch(props.header.room.id));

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
  const keys = (event: KeyboardEvent) => {
    if (event.defaultPrevented || !props.current()) return;
    if (!thread.doneKey(event, macKeys)) panel.key(event, macKeys);
  };
</script>

<svelte:window onkeydown={keys} />
<TabName
  room={place.room.book.title ?? ""}
  services={props.presentation.services}
/>

<header
  data-room-bar
  data-room-document-toolbar
  hidden={(props.bare && !sheet.searching) || undefined}
  class={[
    // With the phone's bottom bar, the search is the only thing up here: its field, over the results.
    props.bare && (sheet.searching ? "min-h-13 px-3 py-1" : "hidden!"),
    HEADER_CONTAINER,
    "flex min-w-0 flex-1 flex-wrap items-center gap-1 font-sans text-sm text-foreground md:flex-nowrap",
  ]}
>
  <PhoneBack bar={props} {place} {sheet} {notices} {t} />
  {#if sheet.searching}<PhoneSearch
      header={props.header}
      pill={!!props.bare}
      {t}
    />{/if}
  <PhoneTitle
    {place}
    {sheet}
    header={props.header}
    agentsOnline={props.agentsOnline ?? 0}
    {onmenu}
    services={props.presentation.services}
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
        {panel}
        {t}
      />{/if}
    {#if layout.mobile}<PhoneActions
        bar={props}
        {place}
        {sheet}
        {thread}
        en={read.en}
        {t}
      />{/if}
  </div>
</header>

{#if place.footBar}<PhoneFootBar
    {foot}
    {sheet}
    roomThreads={place.roomThreads}
    panes={props.panes ?? []}
    en={read.en}
    {t}
  />{/if}
{#if place.renamable}<ThreadRenameDialog
    bind:open={thread.renaming}
    title={thread.title}
    {t}
    onsave={thread.rename}
  />{/if}
