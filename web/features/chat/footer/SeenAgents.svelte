<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { agentOf } from "../model";
  import { doingText, readerKey, readState, type seenGroups } from "./footer";
  import SeenRow from "./SeenRow.svelte";
  /** The agents that read it, work on it, and looked and passed. */
  let {
    groups,
    vb,
  }: { groups: ReturnType<typeof seenGroups>; vb: ChatBridge } = $props();
</script>

{#each groups.agents as reader (readerKey(reader))}<SeenRow
    email={reader.receipt.email}
    agent={reader.receipt}
    {vb}>{readState(vb, reader)}</SeenRow
  >{/each}{#each groups.doing as status, i (i)}<SeenRow
    email={status.ack.email}
    agent={status.ack}
    state="doing"
    {vb}
    >{doingText(vb, status)}{#if status.ack.ts}{" "}·
      <time title={vb.dateTime?.(status.ack.ts)}>{vb.ago(status.ack.ts)}</time
      >{/if}</SeenRow
  >{/each}{#each groups.passed as status (`${agentOf(status.ack)}|${status.ack.email}`)}<SeenRow
    email={status.ack.email}
    agent={status.ack}
    state={status.kind}
    {vb}
    >{vb.t(status.kind === "done" ? "terminou" : "parou")} ·
    <time title={vb.dateTime?.(status.ack.ts)}>{vb.ago(status.ack.ts)}</time
    ></SeenRow
  >{/each}
