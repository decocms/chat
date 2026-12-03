<script lang="ts">
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  /** "Your agents" while the room's agents load: the summary row's exact box (AgentFoot), its face and status line
   *  as placeholders, so the section never drops out on a room or DM switch and the real row fades in over it. */
  let { title }: { title: string } = $props();
</script>

<div
  data-agent-foot="loading"
  aria-busy="true"
  class="flex min-h-12 min-w-0 items-center gap-2.5 px-2.5 py-2 font-sans text-foreground"
>
  <Skeleton class="size-7 shrink-0 rounded-lg" />
  <span class="grid min-w-0 flex-1 gap-1"
    ><span class="truncate text-sm font-medium">{title}</span><Skeleton
      class="h-2.5 w-24 rounded-full"
    /></span
  >
</div>
