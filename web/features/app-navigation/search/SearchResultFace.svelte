<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { HomeLanguage } from "../../home/copy";
  import { roomIcon } from "../../home/model";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { SearchRow } from "../searchRows";
  import { boldParts, rowIcon } from "./look";
  /** What a result shows: the room's picture (or the icon of a link, a thread or a message), its title with the query's
   *  words marked, and its detail. */
  let {
    row,
    query,
    lang,
  }: {
    row: SearchRow;
    query: string;
    lang: HomeLanguage;
  } = $props();
</script>

{#if row.room}<RoomAvatar
    title={row.title}
    icon={roomIcon(row.room)}
    person={row.person}
    {lang}
    size="md"
    surface="background"
  />{:else}<span
    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
    ><Icon icon={rowIcon(row.group)} class="size-4" /></span
  >{/if}
<span class="flex min-w-0 flex-1 flex-col">
  <span
    class={cn(
      "font-medium",
      row.group === "messages" ? "line-clamp-2 break-words" : "truncate",
    )}
    >{#each boldParts(row.title, query) as piece, at (at)}{#if piece.hit}<mark
          class="rounded-sm bg-brand/30 px-px text-inherit">{piece.text}</mark
        >{:else}{piece.text}{/if}{/each}</span
  >
  {#if row.detail}<!-- On the selected row's accent fill, muted-foreground is under 4.5:1 in dark (axe). -->
    <span
      class="truncate text-xs text-muted-foreground in-data-selected:text-accent-foreground/75"
      >{row.detail}</span
    >{/if}
</span>
