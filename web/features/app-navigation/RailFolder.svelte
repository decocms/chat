<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { roomIcon, type RoomSummary } from "../home/model";
  import type { MeResult } from "../../../shared/schemas";
  import { countsOf, needsYouHere, NOTHING_HERE } from "../waits/model";
  import StateBadge from "../waits/StateBadge.svelte";
  import RoomMark from "../room-sidebar/RoomMark.svelte";
  import CallBadge from "../rooms/CallBadge.svelte";
  import { RAIL_COUNT_AT } from "../rooms/railBadges";
  import RailPill from "./RailPill.svelte";
  import { folderSignals, type RailFolder } from "./railFolders";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  import { knownTint, tintText } from "./tints";
  /**
   * A folder on the rail (like Discord's server folders). Closed: one tile with
   * the first four rooms' icons in a 2×2 grid, the red number of what waits on
   * you in all of them, the edge dot when any has news, and the green
   * speaker when a call is on in any of them. Open: a header tile
   * (the folder icon, in the folder's color) and its rooms below it, on one
   * solid block. A click opens or closes it; a right-click opens its menu.
   */
  let {
    folder,
    rooms,
    open,
    named = false,
    lang,
    seen,
    me,
    selected = false,
    target = false,
    ontoggle,
    onmenu,
    children,
  }: {
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    open: boolean;
    /** The rail with names (railNames.ts): the folder spans the row, its name beside its tile. */
    named?: boolean;
    lang: HomeLanguage;
    seen: Readonly<Record<string, number>>;
    /** Your waits and their counts (/api/me): the folder's StateBadge sums its rooms. */
    me: Pick<MeResult, "waits" | "counts"> | null;
    /** The open room is in this folder: a closed folder shows the current bar. */
    selected?: boolean;
    /** A dragged room is over it: let go to put it in. */
    target?: boolean;
    ontoggle: () => void;
    onmenu?: (trigger: HTMLElement, point?: MenuPoint) => void;
    /** The rooms, each a rail tile (AppNavigation sorts them). */
    children: Snippet;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const name = $derived(folder.name || t("Pasta"));
  const signals = $derived(folderSignals(rooms, seen, countsOf(me)));
  const waiting = $derived(
    me
      ? needsYouHere(
          me,
          rooms.map((room) => room.id),
        )
      : NOTHING_HERE,
  );
  const pill = $derived(
    open ? "idle" : selected ? "selected" : (signals.unread ?? "idle"),
  );
  const call = $derived(
    signals.call.length
      ? homeText(lang, "inCall", { names: signals.call.join(", ") })
      : "",
  );
  const details = $derived(
    [
      t(rooms.length === 1 ? "{n} sala" : "{n} salas", { n: rooms.length }),
      call,
      signals.count
        ? homeText(lang, "waiting", { n: signals.count })
        : signals.unread
          ? homeText(lang, signals.unread === "human" ? "newHuman" : "newAgent")
          : "",
    ].filter(Boolean),
  );
</script>

<div
  data-rail-folder={folder.id}
  data-open={open || undefined}
  class={cn(
    "flex w-12 flex-col items-center rounded-2xl outline-offset-2 transition-colors duration-200 ease-out motion-reduce:transition-none",
    open ? "bg-sidebar-accent py-1.5" : "bg-transparent",
    named && "w-full items-stretch px-1.5",
    target && "outline-2 outline-solid outline-foreground",
  )}
>
  <div
    data-rail-folder-head
    class="relative flex select-none"
    use:roomMenuTrigger={onmenu}
  >
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            draggable="false"
            data-rail-folder-tile
            aria-expanded={open}
            aria-label={[name, ...details].join(" · ")}
            aria-keyshortcuts={onmenu ? "Shift+F10" : undefined}
            class={cn(
              "group relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent p-0 outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
              named &&
                "h-9 w-full min-w-0 justify-start gap-2.5 pr-2 text-left text-sidebar-foreground",
              named && !open && "hover:bg-sidebar-accent/70",
            )}
            onclick={(event) => {
              if (event.currentTarget.isConnected) ontoggle();
            }}
          >
            <RailPill state={pill} />
            <!-- the 36px tile (its fill, its icons, its badges), so a row with names keeps them on the tile -->
            <span
              class={cn(
                "relative flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 motion-reduce:transition-none",
                open
                  ? "bg-transparent group-hover:bg-sidebar"
                  : "bg-sidebar-accent group-hover:bg-muted",
              )}
            >
              {#if open}<Icon
                  icon="folder"
                  class={cn("size-5", tintText(knownTint(folder.tint)))}
                />{:else}<span
                  data-rail-folder-icons
                  class="grid grid-cols-2 grid-rows-2 gap-1 p-1"
                  >{#each rooms.slice(0, 4) as room (room.id)}<RoomMark
                      title={room.title ?? "deco.chat"}
                      src={roomIcon(room)}
                      size="3xs"
                    />{/each}</span
                >{/if}
              {#if !open}<StateBadge
                  input={waiting}
                  {lang}
                  size="tray"
                  class={RAIL_COUNT_AT}
                />{/if}
              {#if !open && call}<CallBadge label={call} corner="top" />{/if}
            </span>
            {#if named}<span
                data-rail-name
                class={cn(
                  "min-w-0 truncate text-sm",
                  !open && (signals.unread === "human" || signals.count)
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground",
                )}>{name}</span
              >{/if}
          </button>
        {/snippet}
      </TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={8}
        class="flex max-w-64 flex-col gap-0.5 py-1.5 text-left"
      >
        <span>{name}</span>
        <span class="font-normal opacity-60">{details.join(" · ")}</span>
      </TooltipContent>
    </Tooltip>
  </div>
  <!-- Opens and closes in under 250 ms (height and opacity, ease-out); reduced motion just shows or hides it. -->
  <div
    data-rail-folder-rooms
    inert={!open}
    class={cn(
      "grid w-full transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
    )}
  >
    <div
      role="list"
      aria-label={name}
      class={cn(
        "flex min-h-0 flex-col items-center",
        named && "items-stretch",
        open ? "overflow-visible" : "overflow-hidden",
      )}
    >
      {@render children()}
    </div>
  </div>
</div>
