<script lang="ts">
  import type { SidebarBridge } from "../../../app/sidebar";
  import type { InboxFace } from "../inbox";
  import OpenThreads from "./OpenThreads.svelte";
  let {
    count,
    faces,
    onall,
    vb,
  }: {
    /** The room's open threads, and who posted in them last. */
    count: number;
    faces: readonly InboxFace[];
    onall: () => void;
    vb: SidebarBridge;
  } = $props();
</script>

<div
  data-inbox-empty="you"
  class="flex flex-1 flex-col items-center justify-center gap-2.5 px-3 py-6"
>
  <p class="m-0 text-center text-[13px] leading-5 text-muted-foreground">
    {vb.t("Nada esperando você")}
  </p>
  {#if count}<OpenThreads {count} {faces} {onall} {vb} />{/if}
</div>
