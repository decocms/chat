<script lang="ts">
  import { windowStyle } from "../windowStyle";
  import type { ThreadList } from "./list.svelte";
  import ListRow from "./ListRow.svelte";
  import type { InboxListProps } from "./types";
  /** The rows on the screen; the others are the list's padding. */
  let { list, at }: { list: ThreadList; at: InboxListProps } = $props();
  const view = $derived(list.view);
</script>

<div
  {@attach view.lists}
  data-inbox-list
  use:windowStyle={view.range}
  class="flex min-w-0 flex-col pt-(--inbox-before) pb-(--inbox-after)"
  onfocusin={view.focus}
  onfocusout={view.blur}
>
  {#each list.drawn as row (row.epic.id)}<ListRow {row} {list} {at} />{/each}
</div>
