<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Count from "../../lib/components/Count.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { targetHref, type DmEntry, type RoomTarget } from "../home/model";
  import { cn } from "../../lib/studio/cn";
  import { RAIL_COUNT, RAIL_COUNT_AT } from "../rooms/railBadges";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  import { opensInPlace } from "./linkClick";
  import { dmLabel } from "./rail/words";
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
    named = false,
    onnavigate,
    onmenu,
  }: {
    entry: DmEntry;
    /** Its row in the DM list. */
    row: Pick<RoomRow, "red" | "newCount">;
    lang: HomeLanguage;
    /** The rail with names (railNames.ts): the whole row is the link, the person's name beside the picture. */
    named?: boolean;
    onnavigate: (target: RoomTarget) => void;
    /** Opens the DM's menu (a right-click, a long press, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  const name = () => (entry.self ? homeText(lang, "you") : entry.name);
  const label = $derived(dmLabel(name(), row, lang));
  const target = () => ({ roomId: entry.room.id });
  const href = () => targetHref(target());
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    onmenu?.(entry.room.id, trigger, point);
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensInPlace(event)) onnavigate(target());
  };
</script>

{#snippet face()}
  <Avatar
    subject={{
      kind: "person",
      email: entry.email,
      version: entry.version,
    }}
    size="md"
  />
  {#if row.red}<span data-rail-dm-count class={cn(RAIL_COUNT_AT, "flex")}
      ><Count
        value={row.red}
        {label}
        class={cn("ring-2 ring-sidebar", RAIL_COUNT)}
      /></span
    >{/if}
{/snippet}

<div
  role="listitem"
  data-rail-dm={entry.room.id}
  class={cn("relative", named && "w-full")}
  use:roomMenuTrigger={onmenu ? openMenu : undefined}
>
  <Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        <a
          {...props}
          href={href()}
          aria-label={label}
          class={cn(
            "relative flex shrink-0 outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
            named
              ? "h-9 w-full min-w-0 items-center gap-2.5 rounded-xl pr-2 pl-2 text-sm font-semibold text-sidebar-foreground no-underline transition-colors duration-150 hover:bg-sidebar-accent motion-reduce:transition-none"
              : "size-9 rounded-full",
          )}
          onclick={open}
        >
          {#if named}<span class="relative flex size-9 shrink-0"
              >{@render face()}</span
            ><span class="min-w-0 truncate">{name()}</span
            >{:else}{@render face()}{/if}
        </a>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent side="right" sideOffset={8}>{label}</TooltipContent>
  </Tooltip>
</div>
