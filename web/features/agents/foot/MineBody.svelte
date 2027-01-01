<script lang="ts">
  import type { Snippet } from "svelte";
  import AgentAddRow from "../AgentAddRow.svelte";
  import { roomAgentText } from "../roomCopy";
  /** Your agents with their switches in this room, in a sheet or a popover. */
  let {
    lang,
    room,
    onadd,
    rows,
  }: {
    lang: "pt" | "en";
    /** The room's title. */
    room: string;
    onadd: () => void;
    rows: Snippet;
  } = $props();
</script>

<div data-agent-mine class="grid gap-2">
  <div class="grid gap-0.5 px-1">
    <h3 class="m-0 text-sm font-semibold">
      {roomAgentText(lang, "footAgents")}
    </h3>
    <p class="m-0 text-xs text-muted-foreground">
      {room ? `#${room} · ` : ""}{roomAgentText(lang, "mineHere")}
    </p>
  </div>
  <div class="grid grid-cols-[minmax(0,1fr)]">
    {@render rows()}<AgentAddRow {lang} onclick={onadd} />
  </div>
</div>
