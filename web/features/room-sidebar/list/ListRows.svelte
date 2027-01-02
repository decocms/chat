<script lang="ts">
  import { windowStyle } from "../windowStyle";
  import type { ThreadList } from "./list.svelte";
  import ListRow from "./ListRow.svelte";
  /** The rows on the screen; the others are the list's padding. */
  let { list }: { list: ThreadList } = $props();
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
  {#each list.drawn as row (row.id)}<ListRow
      {row}
      bridge={list.bridge}
    />{/each}
</div>
