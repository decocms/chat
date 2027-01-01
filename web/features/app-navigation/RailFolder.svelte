<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import RailFolderButton from "./rail/RailFolderButton.svelte";
  import RailFolderName from "./rail/RailFolderName.svelte";
  import { folderLook, folderTitle } from "./rail/folderLook";
  import type { Snippet } from "svelte";
  import type { Facts } from "../../../shared/state/types";
  import type { HomeLanguage } from "../home/copy";
  import type { RoomSummary } from "../home/model";
  import type { RailFolder } from "./railFolders";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  /**
   * A folder on the rail (like Discord's server folders). Closed: one tile with
   * the first four rooms' icons in a 2×2 grid, the red number of what waits on
   * you in all of them, the edge dot when any has news, and the green
   * speaker when a call is on in any of them. Open: a header tile
   * (the folder icon, in the folder's color) and its rooms below it, on one
   * solid block. A click opens or closes it; a right-click opens its menu.
   * A double click or F2 opens its name field beside it (`naming`), with the
   * name selected: Enter or a click outside saves, Esc cancels. A folder just
   * made opens it empty: Enter keeps its first room's name, Esc undoes it.
   */
  const props: {
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    open: boolean;
    lang: HomeLanguage;
    /** The state module's facts: the closed folder's red number is the `badge` of its rooms, its mark their news. */
    facts: Facts;
    /** The open room is in this folder: a closed folder shows the current bar. */
    selected?: boolean;
    /** A dragged room is over it: let go to put it in. */
    target?: boolean;
    ontoggle: () => void;
    onmenu?: (trigger: HTMLElement, point?: MenuPoint) => void;
    /** Its name field is open: `made` for a folder just made. */
    naming?: { made: boolean } | null;
    /** A double click or F2: open the name field. */
    onrename?: () => void;
    /** Enter or a click outside, with what was typed. */
    onname?: (typed: string) => void;
    /** Esc. */
    oncancelname?: () => void;
    /** The rail with names (railNames.ts): the head is a row with the folder's name, the block the rail's width. */
    named?: boolean;
    /** The rooms, each a rail tile (rail/drawing.ts sorts them, rail/RailFolderTile draws them). */
    children: Snippet;
  } = $props();
  let head = $state.raw<HTMLElement | null>(null),
    button = $state.raw<HTMLButtonElement | null>(null);
  const name = $derived(folderTitle(props.folder, props.rooms, props.lang));
  const look = $derived(folderLook(props));
  const focusButton = () => {
    if (button?.isConnected) button.focus({ preventScroll: true });
  };
</script>

<div
  data-rail-folder={props.folder.id}
  data-open={props.open || undefined}
  class={cn(
    "flex flex-col rounded-[1.0625rem] outline-offset-2 transition-colors duration-200 ease-out motion-reduce:transition-none",
    props.named ? "w-full items-stretch" : "w-12 items-center",
    props.open ? "bg-sidebar-accent py-1.5" : "bg-transparent",
    props.target && "outline-2 outline-solid outline-foreground",
  )}
>
  <div
    data-rail-folder-head
    class={cn("relative flex select-none", props.named && "w-full")}
    use:roomMenuTrigger={props.onmenu}
    bind:this={head}
  >
    <RailFolderButton
      folder={props.folder}
      rooms={props.rooms}
      open={props.open}
      lang={props.lang}
      named={props.named}
      {name}
      {look}
      hasMenu={!!props.onmenu}
      ontoggle={props.ontoggle}
      onrename={props.onrename}
      bind:ref={button}
    />
  </div>
  {#if props.naming && head}<RailFolderName
      folder={props.folder}
      rooms={props.rooms.length}
      naming={props.naming}
      lang={props.lang}
      anchor={head}
      onname={props.onname}
      oncancel={props.oncancelname}
      onclosed={focusButton}
    />{/if}
  <!-- Opens and closes in under 250 ms (height and opacity, ease-out); reduced motion just shows or hides it. -->
  <div
    data-rail-folder-rooms
    inert={!props.open}
    class={cn(
      "grid w-full transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
      props.open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
    )}
  >
    <div
      role="list"
      aria-label={name}
      class={cn(
        "flex min-h-0 flex-col",
        props.named ? "items-stretch" : "items-center",
        props.open ? "overflow-visible" : "overflow-hidden",
      )}
    >
      {@render props.children()}
    </div>
  </div>
</div>
