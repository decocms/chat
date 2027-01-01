<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { AgentRow } from "./footer";
  import SeenFace from "./SeenFace.svelte";
  import SeenName from "./SeenName.svelte";
  /** A row of the list: the face, the name, and what they did. */
  let {
    email,
    agent,
    state,
    vb,
    children,
  }: {
    email: string;
    agent?: AgentRow;
    state?: string;
    vb: ChatBridge;
    children: Snippet;
  } = $props();
</script>

<div
  data-ack-state={state}
  data-reader-row={agent ? "agent" : "person"}
  class="flex items-center gap-2"
>
  <SeenFace {email} {agent} {vb} /><SeenName {email} {agent} {vb} /><span
    >{@render children()}</span
  >
</div>
