<script lang="ts">
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/cn";
  import {
    callText,
    roomIcon,
    roomStatus,
    targetHref,
    type RoomSummary,
    type RoomTarget,
  } from "../home/model";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { opensInPlace } from "./linkClick";
  import RailPill from "./RailPill.svelte";
  import type { RoomRow } from "../../../shared/state/select";
  import type { HomeLanguage } from "../home/copy";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  /** One room in the rail: its icon or marbled tile, the edge mark (the bar when current, a dot when new), and what waits there. */
  const props: {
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
  const title = $derived(props.room.title ?? "deco.chat");
  const waiting = () => props.waiting ?? 0;
  const details = $derived(
    roomStatus(
      props.room,
      props.news ?? null,
      waiting(),
      props.now,
      props.lang,
    ),
  );
  const roomLabel = () => [title, ...details].join(" · ");
  const target = () => ({ roomId: props.room.id });
  const href = () => targetHref(target());
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    props.onmenu?.(props.room.id, trigger, point);
  const noDrag = (event: DragEvent) => event.preventDefault();
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensInPlace(event)) props.onnavigate(target());
  };
</script>

<!-- New messages are the rail's edge mark (like Discord), not a number: the open room shows its bar instead. -->
{#snippet face()}<RailPill
    state={props.selected ? "selected" : (props.news ?? "idle")}
  /><RoomAvatar
    {title}
    icon={roomIcon(props.room)}
    lang={props.lang}
    busy={(props.room.busy_until ?? 0) > props.now}
    waiting={waiting()}
    call={callText(props.room, props.lang) || null}
    rail
  />{/snippet}

<!-- Sorted by dnd-kit from the rail's list (rail/RailRooms); the browser's own drag of the link is off. -->
<article
  data-room-id={props.room.id}
  class={cn(
    "relative flex touch-pan-y items-center select-none",
    props.named ? "w-full justify-start" : "justify-center",
  )}
  ondragstart={noDrag}
  use:roomMenuTrigger={props.onmenu ? openMenu : undefined}
>
  <Tooltip disabled={!(props.tip ?? true)}>
    <TooltipTrigger>
      {#snippet child({ props: trigger })}
        <a
          {...trigger}
          href={href()}
          draggable="false"
          aria-label={roomLabel()}
          aria-current={props.selected ? "page" : undefined}
          aria-keyshortcuts={props.onmenu ? "Shift+F10" : undefined}
          data-room-tint={props.room.tint ?? undefined}
          class={cn(
            "relative flex shrink-0 rounded-xl outline-offset-2 transition-[opacity,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
            props.named
              ? "h-9 w-full min-w-0 items-center gap-2.5 pr-2 pl-2 text-sm text-sidebar-foreground no-underline"
              : "size-9",
            props.named &&
              (props.onBlock
                ? "hover:bg-sidebar aria-[current=page]:bg-sidebar"
                : "hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent"),
          )}
          onclick={open}
        >
          {#if props.named}<span class="relative flex size-9 shrink-0"
              >{@render face()}</span
            ><span
              data-rail-name
              class={cn(
                "min-w-0 truncate",
                props.news === "human" || waiting() > 0
                  ? "font-semibold"
                  : "font-medium",
              )}>{title}</span
            >{:else}{@render face()}{/if}
        </a>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent
      side="right"
      sideOffset={8}
      class="flex max-w-64 flex-col gap-0.5 py-1.5 text-left"
    >
      <span>{title}</span>
      {#if props.room.summary}<span class="font-normal opacity-80"
          >{props.room.summary}</span
        >{/if}
      {#if details.length}<span class="font-normal opacity-60"
          >{details.join(" · ")}</span
        >{/if}
    </TooltipContent>
  </Tooltip>
</article>
