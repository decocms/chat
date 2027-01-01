<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../../lib/studio/cn";
  import AgentAddRow from "../AgentAddRow.svelte";
  import { FOOT_HEAD } from "../footShape";
  import type { FootState } from "../model";
  import { roomAgentText } from "../roomCopy";
  /** "Seus agents": its title, the rows, and "Adicionar agent" always last. `inline`: with no title of its own. */
  let {
    state,
    inline,
    lang,
    onadd,
    rows,
  }: {
    state: FootState;
    inline: boolean;
    lang: "pt" | "en";
    onadd: () => void;
    rows: Snippet;
  } = $props();
</script>

<div
  data-agent-foot={inline ? "team" : "here"}
  data-agent-status={state}
  class="grid min-w-0 animate-in grid-cols-[minmax(0,1fr)] duration-150 fade-in motion-reduce:animate-none"
>
  {#if !inline}<p class={FOOT_HEAD}>{roomAgentText(lang, "footAgents")}</p>{/if}
  <!-- Four agents, then they scroll: the threads over them keep their room, and "Adicionar agent" stays in view. -->
  <div class={cn("min-w-0", !inline && "max-h-55 overflow-y-auto")}>
    {@render rows()}
  </div>
  <AgentAddRow {lang} onclick={onadd} />
</div>
