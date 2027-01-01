<script lang="ts">
  import { roomAgentText } from "./roomCopy";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import AgentAddRow from "./AgentAddRow.svelte";
  import {
    FOOT_FACE,
    FOOT_HEAD,
    FOOT_ROW,
    FOOT_SUB,
    FOOT_TEXT,
    FOOT_TITLE,
    rowsSeen,
  } from "./footShape";
  /** "Seus agents" while the room's agents load, in the loaded list's exact boxes (AgentFoot): its title, as many rows
   *  as this room had the last time (rowsSeen) and "Adicionar agent" at the end, so nothing moves when they land.
   *  `summary`: the smart Inbox's one row. */
  let {
    lang,
    room = "",
    summary = false,
    head = true,
  }: {
    lang: "pt" | "en";
    room?: string;
    summary?: boolean;
    head?: boolean;
  } = $props();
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
    {#if head}<p class={FOOT_HEAD}>{roomAgentText(lang, "footAgents")}</p>{/if}
    <div class="grid gap-px">
      {#each { length: rowsSeen(room) } as _, i (i)}<div
          data-agent-skeleton
          class="flex h-12 min-w-0 items-center gap-2.5 pr-1 pl-2.5"
        >
          <Skeleton data-avatar="agent" class={FOOT_FACE} />
          <span class={FOOT_TEXT}
            ><span class="flex h-5 items-center"
              ><Skeleton class="h-3 w-20 rounded-full" /></span
            ><span class="flex h-4 items-center"
              ><Skeleton class="h-2.5 w-32 rounded-full" /></span
            ></span
          >
        </div>{/each}
    </div>
    <AgentAddRow {lang} />
  </div>{/if}
