<script lang="ts">
  import type { Snippet } from "svelte";
  import SortableItem from "../../../lib/components/SortableItem.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import RailFolder from "../RailFolder.svelte";
  import RailQuiet from "../RailQuiet.svelte";
  import type { MenuPoint } from "../roomMenuTrigger";
  import type { DrawnFolder } from "./drawing";
  import type { Unfolded } from "./unfolded.svelte";
  /** A folder of the rail at work: it opens, gets its name and its menu, and shows or folds its quiet rooms. */
  const props: {
    controller: AppNavigationSession;
    entry: DrawnFolder;
    lang: HomeLanguage;
    named: boolean;
    unfolded: Unfolded;
    /** A dragged room is over it. */
    target: boolean;
    /** The open room is in it. */
    selected: boolean;
    roomTile: Snippet<[room: RoomSummary, onBlock: boolean]>;
  } = $props();
  const {
    state: nav,
    openFolders,
    personal: { facts },
  } = $derived(props.controller);
  const id = $derived(props.entry.folder.id);
  const open = $derived(openFolders.current.has(id));
  const naming = () =>
    nav.current.folderName?.id === id ? nav.current.folderName : null;
  const toggle = () => props.controller.toggleFolder(id);
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    props.controller.openFolderMenu(id, trigger, point);
  const rename = () => props.controller.renameFolder(id);
  const saveName = (typed: string) =>
    props.controller.saveFolderName(id, typed);
  const cancelName = () => props.controller.cancelFolderName(id);
  const toggleQuiet = () => props.unfolded.toggle(id);
</script>

<RailFolder
  folder={props.entry.folder}
  rooms={props.entry.rooms}
  {open}
  lang={props.lang}
  named={props.named}
  facts={facts.current}
  selected={props.selected}
  target={props.target}
  ontoggle={toggle}
  onmenu={openMenu}
  naming={naming()}
  onrename={rename}
  onname={saveName}
  oncancelname={cancelName}
>
  {#each props.entry.shown as room, index (room.id)}<SortableItem
      sortId={room.id}
      {index}
      group={id}
      disabled={!open}
      role="listitem"
      data-rail-member={room.id}
      data-rail-in={id}
      class="mt-1.5 shrink-0"
    >
      {@render props.roomTile(room, true)}
    </SortableItem>{/each}
  {#if props.entry.quiet}<div
      role="listitem"
      class={cn(
        "mt-1.5 flex shrink-0",
        props.named ? "pl-2" : "justify-center",
      )}
    >
      <RailQuiet
        count={props.entry.quiet}
        open={props.unfolded.has(id)}
        lang={props.lang}
        ontoggle={toggleQuiet}
      />
    </div>{/if}
</RailFolder>
