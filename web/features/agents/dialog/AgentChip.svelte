<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import AgentLogo from "../AgentLogo.svelte";
  import { KIND_NAME, machineLabel, type WizardCard } from "../wizard";
  import type { MineAgent } from "./shape";
  /** What the agent being edited is, and its computer. */
  let {
    agent,
    card,
    lang,
    unnamed,
  }: {
    agent: MineAgent;
    /** Its computer, when it is in your list. */
    card?: WizardCard;
    lang: "pt" | "en";
    /** "computador", for one with no name. */
    unnamed: string;
  } = $props();
  const version = $derived(
    card?.agents.find((each) => each.kind === agent.kind)?.version,
  );
</script>

<div
  data-agent-wizard-picked
  class="flex min-w-0 items-center gap-2 rounded-[0.625rem] bg-muted px-2.5 py-2 text-[0.8125rem]"
>
  <AgentLogo kind={agent.kind} size="sm" /><b class="shrink-0 font-semibold"
    >{KIND_NAME[agent.kind]}</b
  >{#if version}<span class="shrink-0 text-muted-foreground">v{version}</span
    >{/if}<span class="text-muted-foreground">·</span><Icon
    icon="app-laptop"
    class="size-4 shrink-0"
  /><b class="truncate font-semibold"
    >{machineLabel(
      card?.machine.name ?? agent.machine_name ?? unnamed,
      lang,
    )}</b
  >
</div>
