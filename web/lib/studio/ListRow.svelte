<script lang="ts">
  import type { ComponentProps } from "svelte";
  import ListRowContent from "./ListRowContent.svelte";
  import ListRowFrame from "./ListRowFrame.svelte";

  /** One thing in a list: lead, title over meta, and an optional trailing action. `asChild` became `href` for a link and the `child` snippet for any other element. */
  let {
    lead,
    title,
    meta,
    trailing,
    ref = $bindable(null),
    ...frame
  }: Omit<ComponentProps<typeof ListRowFrame>, "content"> &
    ComponentProps<typeof ListRowContent> = $props();
</script>

<ListRowFrame {...frame} bind:ref>
  {#snippet content()}
    <ListRowContent {lead} {title} {meta} {trailing} variant={frame.variant} />
  {/snippet}
</ListRowFrame>
