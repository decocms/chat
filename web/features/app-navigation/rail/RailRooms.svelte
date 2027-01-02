<script lang="ts">
  import SortableList from "../../../lib/components/SortableList.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import RailQuiet from "../RailQuiet.svelte";
  import RailRoom from "../RailRoom.svelte";
  import { createRailDrag } from "./drag.svelte";
  import { railDrawing } from "./drawing";
  import RailDropHint from "./RailDropHint.svelte";
  import RailFolderTile from "./RailFolderTile.svelte";
  import RailTile from "./RailTile.svelte";
  import type { Unfolded } from "./unfolded.svelte";
  /** Your rooms and folders on a computer's rail, in your order (railFolders.ts), as drawn: a drop shows at once
   *  everywhere (the state module's `rail` intent, until /api/me has it). */
  let {
    controller,
    lang,
    named,
    inInbox,
    unfolded,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    /** The rail with names (railNames.ts). */
    named: boolean;
    /** The Inbox is the open place, a thread beside its list. */
    inInbox: boolean;
    unfolded: Unfolded;
  } = $props();
  const {
    personal: { state: personal, facts },
    state: nav,
    openFolders,
  } = $derived(controller);
  const { me, now } = $derived(personal.current);
  const drag = createRailDrag(() => me, {
    isOpen: (folder) => openFolders.peek().has(folder),
    save: (next) => controller.rail(next),
  });
  const drawing = $derived(
    railDrawing(
      drag.shape,
      me,
      facts.current,
      nav.current.roomId,
      unfolded.has,
    ),
  );
  const isCurrent = (room: RoomSummary) =>
    (inInbox ? null : nav.current.roomId) === room.id;
  const searchQuiet = (element: HTMLElement) =>
    controller.openSearch(element, drawing.quiet);
  // The rail decides what a drag does (`manual`), so the list reports no move of its own.
  const nothing = () => {};
</script>

{#snippet roomTile(room: RoomSummary, onBlock: boolean)}<RailRoom
    {room}
    {lang}
    {now}
    selected={isCurrent(room)}
    news={drawing.rows.get(room.id)?.news ?? null}
    waiting={drawing.rows.get(room.id)?.red ?? 0}
    {named}
    {onBlock}
    onnavigate={controller.callbacks.navigate}
    onmenu={controller.openMenu}
  />{/snippet}

<div
  class={cn(
    "flex min-h-0 min-w-0 flex-1 flex-row items-center self-stretch overflow-x-auto max-md:hidden px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-2 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:px-2",
    named && "md:items-stretch",
  )}
  role="list"
  aria-label={homeText(lang, "home")}
  data-tour="rooms"
  {@attach drag.list}
>
  <SortableList ids={drawing.ids} onmove={nothing} manual={drag.manual}>
    {#each drawing.tiles as tile, index (tile.id)}<RailTile
        {tile}
        {index}
        {named}
        target={drag.into === tile.id}
        >{#if tile.entry.kind === "room"}{@render roomTile(
            tile.entry.room,
            !!tile.tint,
          )}{:else}<RailFolderTile
            {controller}
            entry={tile.entry}
            {lang}
            {named}
            {unfolded}
            target={drag.into === tile.id}
            selected={tile.entry.rooms.some(isCurrent)}
            {roomTile}
          />{/if}</RailTile
      >{/each}
  </SortableList>
  {#if drawing.quiet.length}<!-- "Outras salas (N)": it opens Cmd+K with only them. -->
    <div
      role="listitem"
      data-rail-quiet-loose
      class={cn("mt-2.5 flex shrink-0", !named && "justify-center")}
    >
      <RailQuiet
        count={drawing.quiet.length}
        open={false}
        others
        {named}
        {lang}
        ontoggle={searchQuiet}
      />
    </div>{/if}
</div>
<RailDropHint {drag} {me} {lang} />
