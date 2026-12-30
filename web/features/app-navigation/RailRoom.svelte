<script lang="ts">
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { HomeLanguage } from "../home/copy";
  import {
    callText,
    roomIcon,
    roomStatus,
    targetHref,
    type RoomSummary,
    type RoomTarget,
  } from "../home/model";
  import RailPill from "./RailPill.svelte";
  import RailRing from "./RailRing.svelte";
  import { storedRoomTint } from "../rooms/iconTint";
  import type { RoomRow } from "../../../shared/state/select";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  /** One room in the rail: its icon or marbled tile, the edge mark (the bar when current, a dot when new), and what waits there. */
  let {
    room,
    lang,
    now,
    news = null,
    waiting = 0,
    selected = false,
    tip = true,
    named = false,
    onBlock = false,
    onnavigate,
    onmenu,
  }: {
    room: RoomSummary;
    lang: HomeLanguage;
    now: number;
    /** Who wrote since you read it (the state module's `roomRow`). */
    news?: RoomRow["news"];
    /** The red number here (the state module's `badge`, shared/state/select.ts). */
    waiting?: number;
    selected?: boolean;
    /** false: a hover opens something else beside it (the pinned rooms' list, PinnedRooms). */
    tip?: boolean;
    /** The rail with names (railNames.ts): the whole row is the link, the room's name beside its tile. */
    named?: boolean;
    /** On an open folder's block (or the pinned rooms'): the row's hover is the rail's colour, not the block's. */
    onBlock?: boolean;
    onnavigate: (target: RoomTarget) => void;
    /** Opens the room's menu (a right-click, a long press, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  // New messages are the rail's edge mark (like Discord), not a number: the open room shows its bar instead.
  const pill = $derived(selected ? "selected" : (news ?? "idle"));
  const title = $derived(room.title ?? "deco.chat");
  const busy = $derived((room.busy_until ?? 0) > now);
  const details = $derived(roomStatus(room, news, waiting, now, lang));
  const icon = $derived(roomIcon(room));
  const call = $derived(callText(room, lang) || null);
</script>

<!-- Sorted by dnd-kit from the rail's list (AppNavigation); the browser's own drag of the link is off. -->
<article
  data-room-id={room.id}
  class={cn(
    "relative flex touch-pan-y items-center select-none",
    named ? "w-full justify-start" : "justify-center",
  )}
  ondragstart={(event) => event.preventDefault()}
  use:roomMenuTrigger={onmenu
    ? (trigger, point) => onmenu(room.id, trigger, point)
    : undefined}
>
  <Tooltip disabled={!tip}>
    <TooltipTrigger>
      {#snippet child({ props })}
        <a
          {...props}
          href={targetHref({ roomId: room.id })}
          draggable="false"
          aria-label={[title, ...details].join(" · ")}
          aria-current={selected ? "page" : undefined}
          aria-keyshortcuts={onmenu ? "Shift+F10" : undefined}
          data-room-tint={room.tint ?? undefined}
          class={cn(
            "relative flex shrink-0 rounded-xl outline-offset-2 transition-[opacity,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
            named
              ? [
                  "h-9 w-full min-w-0 items-center gap-2.5 pr-2 pl-2 text-sm text-sidebar-foreground no-underline",
                  onBlock
                    ? "hover:bg-sidebar aria-[current=page]:bg-sidebar"
                    : "hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent",
                ]
              : "size-9",
          )}
          onclick={(event) => {
            if (
              !event.currentTarget.isConnected ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              event.altKey ||
              event.button !== 0
            )
              return;
            event.preventDefault();
            onnavigate({ roomId: room.id });
          }}
        >
          {#if named}<span class="relative flex size-9 shrink-0"
              ><RailPill state={pill} /><RoomAvatar
                {title}
                {icon}
                {lang}
                {busy}
                {waiting}
                {call}
                rail
              /></span
            ><span
              data-rail-name
              class={cn(
                "min-w-0 truncate",
                news === "human" || waiting > 0
                  ? "font-semibold"
                  : "font-medium",
              )}>{title}</span
            >{:else}
            <RailPill state={pill} />{#if selected}<RailRing
                tint={storedRoomTint(room.tint, room.icon_tint)}
                room={{ title, icon }}
              />{/if}
            <RoomAvatar {title} {icon} {lang} {busy} {waiting} {call} rail />
          {/if}
        </a>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent
      side="right"
      sideOffset={8}
      class="flex max-w-64 flex-col gap-0.5 py-1.5 text-left"
    >
      <span>{title}</span>
      {#if room.summary}<span class="font-normal opacity-80"
          >{room.summary}</span
        >{/if}
      {#if details.length}<span class="font-normal opacity-60"
          >{details.join(" · ")}</span
        >{/if}
    </TooltipContent>
  </Tooltip>
</article>
