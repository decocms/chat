<script lang="ts">
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  /** A line of text that is not here yet. */
  let { width, height = "h-3" }: { width: string; height?: string } = $props();
</script>

<Skeleton class={[height, width, "rounded-full"].join(" ")} />
