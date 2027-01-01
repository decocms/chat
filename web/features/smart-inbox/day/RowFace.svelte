<script lang="ts">
  import type { Snippet } from "svelte";
  import type { BriefRow } from "../brief";
  import BriefAvatar from "./BriefAvatar.svelte";
  import type { RowLook } from "./look";
  /** What a row shows: its room, its title, and one line under it. */
  let {
    row,
    look,
    children,
  }: { row: BriefRow; look: RowLook; children: Snippet } = $props();
</script>

<BriefAvatar book={row.book} room={row.room} {look} /><span
  class="flex min-w-0 flex-1 flex-col leading-[1.3]"
  ><span class="truncate">{row.title}</span>{@render children()}</span
>
