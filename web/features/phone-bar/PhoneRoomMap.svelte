<script module lang="ts">
  const SCROLLER =
      "gap-4 overflow-y-auto px-3 pb-3 font-sans text-sm text-foreground",
    // More of it is under the foot: it fades there, so the cut does not look like the end.
    SCROLLER_MORE = `${SCROLLER} mask-b-from-[calc(100%-4rem)] mask-b-to-100%`;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { CHANNEL_NAME } from "../../../shared/dm";
  import { badge } from "../../../shared/state/select";
  import Button from "../../lib/studio/Button.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { searchPlaceholder } from "../chat/roomSearch";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import { PILL_GROW } from "./look";
  import { MapLevel } from "./map/level.svelte";
  import MapActions from "./map/MapActions.svelte";
  import MapHead from "./map/MapHead.svelte";
  import MapOpenThread from "./map/MapOpenThread.svelte";
  import MapPlaces from "./map/MapPlaces.svelte";
  import MapRooms from "./map/MapRooms.svelte";
  import MapThreadUnder from "./map/MapThreadUnder.svelte";
  import { callLabel, roomPlaces } from "./map/places";
  import { mapRooms, NO_ROOMS } from "./map/rooms";
  import { MapThread } from "./map/thread.svelte";
  import { MapTravel } from "./map/travel";
  import type { PhoneRoomMapProps } from "./map/types";
  import { threadLine } from "./model";
  import { focusButton, focusLost } from "./rowFocus";

  /**
   * The map of a room, from the phone's bottom bar: only places to go, with the one you are in marked. What you do to the
   * thread or the room (its status, link, name, calls, deleting it) is one level in, behind ⋯; over an open thread, behind
   * the thread's own row, which comes first. Each level is a layer of the room's history (layers.ts), so the system's Back
   * closes it. The search is here only over a list or a pane: a conversation has it at the top.
   */
  const props: PhoneRoomMapProps = $props();
  const {
    layer,
    services,
    state: application,
  } = untrack(() => ({
    layer: props.layout.layer,
    services: props.presentation.services,
    state: props.presentation.services.state,
  }));
  const { at, t } = untrack(() => ({ at: props.at, t: props.at.t }));
  const { personal } = services;
  const level = new MapLevel(
    () => props.layout,
    () => layer.current,
  );
  const travel = new MapTravel(props, () => application.current.route);
  const thread = new MapThread(props);
  const lang = () => (services.language === "en" ? "en" : "pt");
  const me = () => personal.state.current.me;
  /** Over the open thread itself, its row goes to what you do to it. */
  const inThread = () => at.here === "chat" && at.threadName !== null;
  const places = $derived(roomPlaces(props, lang() === "en"));
  // Before the drawer has slid shut the row is empty already: a closed map counts no room.
  const rooms = $derived(
    level.open
      ? mapRooms(personal.facts.current, me(), at.room.id, lang())
      : NO_ROOMS,
  );
  /** A call starts in the press itself, then the map closes. */
  const starting = (start: (() => void) | undefined) =>
    start &&
    (() => {
      if (!props.current()) return;
      start();
      level.close();
    });
  const rename = () => travel.go(thread.openRename);
  const kill = () => travel.go(thread.kill);
  /** The name that opened it can be gone: a pane has its own, in the bar. */
  function focusName(event: Event) {
    const inMap = document.activeElement?.closest("[data-phone-map]");
    if (!props.current() || !(inMap || focusLost())) return;
    event.preventDefault();
    focusButton("[data-phone-bar-place]");
  }
</script>

<Drawer open={level.open} onOpenChange={level.asked}
  ><DrawerContent
    side="bottom"
    grow={PILL_GROW}
    closeLabel={t("Fechar")}
    data-phone-map={level.shown}
    onCloseAutoFocus={focusName}
    class={level.more ? SCROLLER_MORE : SCROLLER}
  >
    <div class="contents" onclickcapture={level.guard}>
      {#if level.shown === "map"}
        {#if at.threadName !== null && inThread()}<MapOpenThread
            {t}
            name={at.threadName}
            line={threadLine(at.epic, at.tasks, t)}
            onclick={level.actions}
          />{/if}
        <MapHead
          {t}
          lang={lang()}
          room={at.room}
          me={me()}
          solo={props.solo}
          icon={props.header.roomIcon}
          title={at.roomTitle}
          subtitle={at.subtitle}
          actions={inThread()
            ? undefined
            : t(at.epic ? "Ações da thread" : "Ações da sala")}
          onactions={level.actions}
        />
        {#if at.threadName !== null && !inThread()}<MapThreadUnder
            {t}
            name={at.threadName}
            onclick={travel.thread}
          />{/if}
        <MapPlaces
          {t}
          title={at.threadName !== null && !inThread()
            ? props.solo
              ? CHANNEL_NAME
              : t("Nesta sala")
            : undefined}
          main={places.main}
          rest={places.rest}
          onpick={travel.place}
          onagents={props.onagents && travel.agents}
        />
        <MapRooms
          {t}
          lang={lang()}
          inbox={badge(personal.facts.current, "threads")}
          {rooms}
          oninbox={travel.inbox}
          onroom={travel.room}
        />
        {#if at.here !== "chat"}<Button
            variant="ghost"
            data-phone-map-search
            class="h-12 w-full justify-start gap-3 rounded-full bg-muted px-4 text-base font-normal text-muted-foreground"
            onclick={travel.search}
            ><Icon icon="search-md" size={20} class="size-5" /><span
              class="min-w-0 truncate"
              >{searchPlaceholder(at.room.book, t)}</span
            ></Button
          >{/if}
      {:else}<MapActions
          {t}
          title={at.threadName ?? at.roomTitle}
          header={props.header}
          epic={at.epic}
          callLabel={callLabel(at.room, t)}
          onback={level.back}
          onpicked={level.close}
          oncopylink={thread.copyLink}
          onrename={thread.renamable ? rename : undefined}
          oncall={starting(props.onstartcall)}
          onplaincall={props.onstartcall && starting(props.onstartcallplain)}
          onkill={thread.killable ? kill : undefined}
        />{/if}
      <span use:level.end aria-hidden="true" class="-mt-4 h-0 shrink-0"></span>
    </div></DrawerContent
  ></Drawer
>
{#if thread.renamable}<ThreadRenameDialog
    bind:open={thread.renaming}
    title={thread.title}
    {t}
    onsave={thread.rename}
  />{/if}
