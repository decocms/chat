<script lang="ts">
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../../lib/studio/cn";
  import RailFolderFace from "./RailFolderFace.svelte";
  import type { folderLook } from "./folderLook";
  import type { HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { RailFolder } from "../railFolders";
  /**
   * The head of a folder: a click opens or closes it, a double click or F2 renames it.
   * The tile's content takes no pointer: the first click swaps it (the 2×2
   * icons for the folder icon), and a double click needs one target.
   */
  let {
    ref = $bindable(null),
    ...folder
  }: {
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    open: boolean;
    lang: HomeLanguage;
    /** The rail with names: the head is a row with the folder's name. */
    named?: boolean;
    ontoggle: () => void;
    /** A double click or F2. */
    onrename?: () => void;
    name: string;
    look: ReturnType<typeof folderLook>;
    /** It opens a menu: its keys are told to a screen reader. */
    hasMenu: boolean;
    ref?: HTMLButtonElement | null;
  } = $props();
  const keys = () => (folder.onrename ? "Shift+F10 F2" : "Shift+F10");
  const toggle = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) folder.ontoggle();
  };
  function rename(event: Event) {
    if (!folder.onrename) return;
    event.preventDefault();
    folder.onrename();
  }
  const renameKey = (event: KeyboardEvent) => {
    if (event.key === "F2") rename(event);
  };
</script>

{#snippet face()}<RailFolderFace
    folder={folder.folder}
    rooms={folder.rooms}
    open={folder.open}
    lang={folder.lang}
    look={folder.look}
  />{/snippet}

<Tooltip>
  <TooltipTrigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        draggable="false"
        data-rail-folder-tile
        aria-expanded={folder.open}
        aria-label={`${folder.name} · ${folder.look.details.join(" · ")}`}
        aria-keyshortcuts={folder.hasMenu ? keys() : undefined}
        bind:this={ref}
        class={cn(
          "relative flex shrink-0 cursor-pointer items-center border-0 p-0 outline-offset-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
          folder.named
            ? "group h-9 w-full min-w-0 justify-start gap-2.5 rounded-xl bg-transparent pr-2 pl-2 text-left text-sm font-medium text-sidebar-foreground"
            : "size-9 justify-center rounded-[0.6875rem]",
          folder.named &&
            (folder.open ? "hover:bg-sidebar" : "hover:bg-sidebar-accent"),
          !folder.named &&
            (folder.open
              ? "bg-transparent hover:bg-sidebar"
              : "bg-sidebar-accent hover:bg-muted"),
        )}
        onclick={toggle}
        ondblclick={rename}
        onkeydown={renameKey}
      >
        {#if folder.named}<span
            class={cn(
              "relative flex size-9 shrink-0 items-center justify-center rounded-[0.6875rem] transition-colors duration-150 motion-reduce:transition-none",
              !folder.open && "bg-sidebar-accent group-hover:bg-muted",
            )}>{@render face()}</span
          ><span class="min-w-0 truncate">{folder.name}</span
          >{:else}{@render face()}{/if}
      </button>
    {/snippet}
  </TooltipTrigger>
  <TooltipContent
    side="right"
    sideOffset={8}
    class="flex max-w-64 flex-col gap-0.5 py-1.5 text-left"
  >
    <span>{folder.name}</span>
    <span class="font-normal opacity-60">{folder.look.details.join(" · ")}</span
    >
  </TooltipContent>
</Tooltip>
