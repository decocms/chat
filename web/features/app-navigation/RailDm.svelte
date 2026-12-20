<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Count from "../../lib/components/Count.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { targetHref, type DmEntry, type RoomTarget } from "../home/model";
  import { cn } from "../../lib/studio/utils";
  import { RAIL_COUNT, RAIL_COUNT_AT } from "../rooms/railBadges";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  import { badgeLabel } from "../waits/badge";
  import { createApplicationCopy } from "../application/copy";
  import type { RoomRow } from "../../../shared/state/select";
  /**
   * A DM with something new, under Home in the rail (like Discord): the person's picture with its row's red number
   * (the DM list's, shared/state/select.ts `roomRows`) inside its bottom right corner (where every rail number goes,
   * railBadges.ts), the same Count as a room's. A click opens the DM. Your own DM is named "Você" ("You"), as in the DM
   * list, not with your own name.
   */
  let {
    entry,
    row,
    lang,
    onnavigate,
    onmenu,
  }: {
    entry: DmEntry;
    /** Its row in the DM list. */
    row: Pick<RoomRow, "red" | "newCount">;
    lang: HomeLanguage;
    onnavigate: (target: RoomTarget) => void;
    /** Opens the DM's menu (a right-click, a long press, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  const label = $derived(
    [
      entry.self ? homeText(lang, "you") : entry.name,
      badgeLabel(
        { count: row.red, unread: row.newCount },
        createApplicationCopy(lang),
      ),
    ]
      .filter(Boolean)
      .join(" · "),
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
          class="relative flex size-9 shrink-0 rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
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
          <Avatar
            subject={{
              kind: "person",
              email: entry.email,
              version: entry.version,
            }}
            size="md"
          />
          {#if row.red}<span
              data-rail-dm-count
              class={cn(RAIL_COUNT_AT, "flex")}
              ><Count
                value={row.red}
                {label}
                class={cn("ring-2 ring-sidebar", RAIL_COUNT)}
              /></span
            >{/if}
        </a>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent side="right" sideOffset={8}>{label}</TooltipContent>
  </Tooltip>
</div>
