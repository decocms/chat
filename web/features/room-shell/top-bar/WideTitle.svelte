<script lang="ts">
  import { untrack } from "svelte";
  import { CHANNEL_NAME } from "../../../../shared/dm";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { OpenRoomMenu } from "../../app-navigation/roomMenuTrigger";
  import VibeCube from "../../home/VibeCube.svelte";
  import HistoryButtons from "../../navigation/HistoryButtons.svelte";
  import PlacePill from "../PlacePill.svelte";
  import RoomBarTitle from "../RoomBarTitle.svelte";
  import { HEADER_TITLE_MIN } from "../shape";
  import type { HeaderPlace } from "./place.svelte";
  import type { ThreadsToggle } from "./threadsToggle";
  import ThreadsToggleButton from "./ThreadsToggleButton.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** A computer: ◧, the history, and the place you are in. */
  const {
    place,
    toggle,
    header,
    drafts,
    list,
    current,
    onmenu,
    lang,
    t,
  }: Pick<RoomHeaderProps, "header" | "drafts" | "list" | "current"> & {
    place: HeaderPlace;
    toggle: ThreadsToggle;
    onmenu: OpenRoomMenu | undefined;
    lang: "pt" | "en";
    t: Translate;
  } = $props();
  const closed = $derived(place.barClosed || place.listClosed);
  const unsentChanges = untrack(() => drafts?.unsentChanges);
  const mainDraft = $derived.by(() => {
    void $unsentChanges;
    return (
      place.inThread &&
      !!drafts?.unsent(header.room.me, header.room.id).has("main")
    );
  });
</script>

<!-- Desktop, one bar over chat and pane: what fills the middle (with the epic's actions), then the pane's tabs at the end. -->
<div class="contents md:flex md:min-w-0 md:flex-1 md:items-center md:gap-1">
  <!-- ◧ only with the threads box closed: open, it is in the box's top row (Sidebar; Pamela, thread a2bc8406). -->
  {#if closed}<ThreadsToggleButton
      toggle={place.barClosed ? toggle : undefined}
      {current}
      {t}
    />{/if}
  <!-- ← → of the history, after ◧ (a phone has its own ← and the system's back). -->
  <HistoryButtons
    {t}
    class={closed ? "hidden md:flex" : "hidden md:flex -ml-2"}
  />
  {#if place.inbox}<!-- Beside the Inbox's list: the bar starts with the Inbox, then the room and the thread (Pamela, thread
       a2bc8406: "Inbox › sala › thread"). --><span
      class="ml-1 hidden min-w-0 shrink-0 items-center gap-1.5 md:flex"
      ><PlacePill title="Inbox" tint="purple" round
        >{#snippet icon()}<VibeCube size="xs" />{/snippet}</PlacePill
      ><Icon
        icon="chevron-right"
        size={14}
        class="shrink-0 text-subtle-foreground"
      /></span
    >{/if}
  <div
    data-header-title
    class={["hidden flex-1 basis-0 md:flex", HEADER_TITLE_MIN]}
  >
    {#if place.soloMain}<span
        data-smart-title
        class="flex min-w-0 flex-col leading-5"
        ><b class="truncate text-sm font-semibold">{CHANNEL_NAME}</b><span
          class="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
          ><span class="truncate"
            >{t("Seu Inbox · avisos, novidades e resumo")}</span
          ><span aria-hidden="true">·</span><Icon
            icon="lock-01"
            size={12}
            class="shrink-0"
          /><span class="shrink-0">{t("resumo só seu")}</span></span
        ></span
      >{:else}<RoomBarTitle
        room={header.room}
        thread={header.thread}
        owner={header.owner}
        vb={header.vb}
        {mainDraft}
        {list}
        roomIcon={header.roomIcon}
        roomTint={header.roomTint ?? null}
        {lang}
        threads={place.barClosed ? toggle : undefined}
        {onmenu}
      />{/if}
  </div>
</div>
