<script lang="ts">
  import SortableItem from "../../lib/components/SortableItem.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { Rail } from "./rail.svelte";
  import type { DrawnFolder } from "./railDrawing";
  import RailFolder from "./RailFolder.svelte";
  import RailQuiet from "./RailQuiet.svelte";
  import RailRoomTile from "./RailRoomTile.svelte";
  import type { MenuPoint } from "./roomMenuTrigger";
  /** A folder of the rail: its tile, the rooms it shows, and the "+N" of the quiet ones. */
  let {
    rail,
    entry,
    target,
  }: {
    rail: Rail;
    entry: DrawnFolder;
    /** A dragged room is over it. */
    target: boolean;
  } = $props();
  const id = $derived(entry.folder.id);
  const open = $derived(rail.isOpen(id));
  const toggle = () => rail.controller.toggleFolder(id);
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    rail.controller.openFolderMenu(id, trigger, point);
  const rename = () => rail.controller.renameFolder(id);
  const saveName = (typed: string) => rail.controller.saveFolderName(id, typed);
  const cancelName = () => rail.controller.cancelFolderName(id);
  const toggleQuiet = () => rail.unfolded.toggle(id);
</script>

<RailFolder
  folder={entry.folder}
  rooms={entry.rooms}
  {open}
  lang={rail.lang}
  named={rail.named}
  facts={rail.facts}
  selected={entry.rooms.some((room) => rail.isCurrent(room.id))}
  {target}
  ontoggle={toggle}
  onmenu={openMenu}
  naming={rail.naming(id)}
  onrename={rename}
  onname={saveName}
  oncancelname={cancelName}
>
  {#each entry.shown as room, index (room.id)}<SortableItem
      sortId={room.id}
      {index}
      group={id}
      disabled={!open}
      role="listitem"
      data-rail-member={room.id}
      data-rail-in={id}
      class="mt-1.5 shrink-0"
    >
      <RailRoomTile {rail} {room} onBlock />
    </SortableItem>{/each}
  {#if entry.quiet}<div
      role="listitem"
      class={cn("mt-1.5 flex shrink-0", rail.named ? "pl-2" : "justify-center")}
    >
      <RailQuiet
        count={entry.quiet}
        open={rail.unfolded.has(id)}
        lang={rail.lang}
        ontoggle={toggleQuiet}
      />
    </div>{/if}
</RailFolder>
