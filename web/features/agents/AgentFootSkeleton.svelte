<script lang="ts">
  import { roomAgentText } from "./roomCopy";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import AgentAddRow from "./AgentAddRow.svelte";
  import {
    FOOT_FACE,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
  } from "./footShape";
  /** The room's add row stays at the foot while its agents load. The smart Inbox has its own summary. */
  let { lang, summary = false }: { lang: "pt" | "en"; summary?: boolean } =
    $props();
</script>

{#if summary}<div data-agent-foot="loading" aria-busy="true" class={FOOT_ROW}>
    <Skeleton data-avatar="agent" class={FOOT_FACE} />
    <span class={FOOT_TEXT}
      ><span data-foot-title class={FOOT_TITLE}
        >{roomAgentText(lang, "footAgents")}</span
      ><span data-foot-sub class="{FOOT_SUB} flex items-center"
        ><Skeleton class="h-2.5 w-24 rounded-full" /></span
      ></span
    >
  </div>{:else}<div
    data-agent-foot="loading"
    aria-busy="true"
    class="grid min-w-0 grid-cols-[minmax(0,1fr)]"
  >
    <AgentAddRow {lang} />
  </div>{/if}
