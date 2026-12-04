<script lang="ts">
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import {
    FOOT_FACE,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
  } from "./footShape";
  /** "Your agents" while the room's agents load: the summary row's exact box (AgentFoot), its face and status line
   *  as placeholders, so the section never drops out on a room or DM switch and the real row fades in over it. */
  let { title }: { title: string } = $props();
</script>

<div data-agent-foot="loading" aria-busy="true" class={FOOT_ROW}>
  <Skeleton data-avatar="agent" class={FOOT_FACE} />
  <span class={FOOT_TEXT}
    ><span data-foot-title class={FOOT_TITLE}>{title}</span><span
      data-foot-sub
      class="{FOOT_SUB} flex items-center"
      ><Skeleton class="h-2.5 w-24 rounded-full" /></span
    ></span
  >
</div>
