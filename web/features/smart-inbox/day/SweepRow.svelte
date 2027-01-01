<script lang="ts">
  import type { BriefSweep } from "../../../../shared/inboxBrief";
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  import BriefAvatar from "./BriefAvatar.svelte";
  import type { RowLook } from "./look";
  /** A stuck thread that "Dispensar N paradas" offers, and why. */
  let {
    row,
    look,
    picked,
    onpick,
  }: {
    row: BriefSweep;
    look: RowLook;
    picked: boolean;
    onpick: (key: string, on: boolean) => void;
  } = $props();
  const id = $props.id();
  const pick = (on: boolean) => onpick(row.key, on);
</script>

<li>
  <label
    for={id}
    data-brief-sweep-row={row.key}
    class="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-accent/40"
    ><Checkbox {id} checked={picked} onCheckedChange={pick} /><BriefAvatar
      book={row.book}
      room={row.room}
      {look}
    /><span class="min-w-0 flex-1 truncate">{row.title}</span><span
      class="shrink-0 text-xs text-muted-foreground max-md:hidden"
      >{look.words.verb(row.verb)} · {look.words.why(row.why)}</span
    ></label
  >
</li>
