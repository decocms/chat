<script lang="ts">
  import AgentFootSkeleton from "../../agents/AgentFootSkeleton.svelte";
  import { dmFoot } from "../dmFoot";
  const props: { lang: "pt" | "en"; summary: boolean } = $props();
</script>

<!-- One node for the whole DM visit (and for a thread the Inbox opened beside its list), DM → DM too: the open DM's
  agents (dmFoot.ts), or their skeleton while the next DM's land, never nothing (Gimenes: the section blinked). -->
<div data-dm-agents>
  {#if dmFoot.current}{@render dmFoot.current()}{:else}<div
      data-document-pane="agents"
    >
      <AgentFootSkeleton lang={props.lang} summary={props.summary} />
    </div>{/if}
</div>
