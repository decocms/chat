<script lang="ts">
  import Count from "../../lib/components/Count.svelte";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { targetHref, type DmEntry, type RoomTarget } from "../home/model";
  import { cn } from "../../lib/studio/utils";
  import { RAIL_COUNT, RAIL_COUNT_AT } from "../rooms/railBadges";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  /**
   * A DM with something new, under Home in the rail (like Discord): the
   * person's picture with the new messages as the one number inside its
   * bottom right corner (where every rail number goes, railBadges.ts), the same Count as a room's waits (a DM message is addressed to
   * you). A click opens the DM. Your own DM is named "Você" ("You"), as in the DM list, not with your own name.
   */
  let {
    entry,
    count,
    lang,
    named = false,
    onnavigate,
    onmenu,
  }: {
    entry: DmEntry;
    count: number;
    lang: HomeLanguage;
    /** The rail with names (railNames.ts): the whole row is the link, the person's name (bold: news) beside the face. */
    named?: boolean;
    onnavigate: (target: RoomTarget) => void;
    /** Opens the DM's menu (a right-click, a long press, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  const name = $derived(entry.self ? homeText(lang, "you") : entry.name);
  const label = $derived(
    homeText(lang, "dmUnread", {
      name,
      n: count,
    }),
  );
</script>

<div
  role="listitem"
  data-rail-dm={entry.room.id}
  class="relative"
  use:roomMenuTrigger={onmenu
    ? (trigger, point) => onmenu(entry.room.id, trigger, point)
    : undefined}
>
  <Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        <a
          {...props}
          href={targetHref({ roomId: entry.room.id })}
          aria-label={label}
          class={cn(
            "relative flex size-9 shrink-0 rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
            named &&
              "h-9 w-full min-w-0 items-center gap-2.5 rounded-xl pr-2 text-foreground no-underline hover:bg-sidebar-accent/70",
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
            onnavigate({ roomId: entry.room.id });
          }}
        >
          <!-- the face and its number in their own 36px box, so a row with names keeps the number on the face -->
          <span class="relative flex size-9 shrink-0"
            ><PersonAvatar
              size="md"
              email={entry.email}
              version={entry.version}
            /><span data-rail-dm-count class={cn(RAIL_COUNT_AT, "flex")}
              ><Count
                value={count}
                {label}
                class={cn("ring-2 ring-sidebar", RAIL_COUNT)}
              /></span
            ></span
          >
          {#if named}<span
              data-rail-name
              class="min-w-0 truncate text-sm font-semibold">{name}</span
            >{/if}
        </a>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent side="right" sideOffset={8}>{label}</TooltipContent>
  </Tooltip>
</div>
