<script lang="ts">
  import type { AgentKind } from "../../../../shared/agentKinds";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import AgentLogo from "../AgentLogo.svelte";
  import { KIND_NAME } from "../wizard";
  import type { Bringing } from "./bringing.svelte";
  /** An agent that a computer can run: one click adds it there. */
  let {
    machine,
    kind,
    bringing,
  }: { machine: string; kind: AgentKind; bringing: Bringing } = $props();
  const spins = $derived(bringing.isAdding(machine, kind));
  const bring = () => void bringing.bring(machine, kind);
</script>

<Button
  variant="outline"
  data-agent-bring={kind}
  aria-busy={spins}
  disabled={bringing.busy}
  class="h-10 min-w-0 justify-start gap-2 bg-card px-2"
  onclick={bring}
  ><AgentLogo {kind} size="sm" /><span class="truncate">{KIND_NAME[kind]}</span
  >{#if spins}<Spinner size="xs" class="ml-auto" />{/if}</Button
>
