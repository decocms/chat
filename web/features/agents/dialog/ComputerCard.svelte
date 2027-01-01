<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { machineLabel, type WizardCard } from "../wizard";
  import BringButton from "./BringButton.svelte";
  import type { Bringing } from "./bringing.svelte";
  import type { DialogText } from "./shape";
  /** A computer: its name, and each agent it can run as a button that brings it. Off, or with no agent: one line. */
  let {
    card,
    here,
    bringing,
    lang,
    text,
    ago,
  }: {
    card: WizardCard;
    /** It is this computer. */
    here: boolean;
    bringing: Bringing;
    lang: "pt" | "en";
    text: DialogText;
    ago: (ts: number) => string;
  } = $props();
  const machine = $derived(card.machine);
  const error = $derived(bringing.errorOn(machine.id));
  function status() {
    if (card.state !== "offline") return here ? text("wizThisComputer") : "";
    return machine.seen_at
      ? text("wizSeen", { ago: ago(machine.seen_at) })
      : text("agentOffline");
  }
</script>

<section
  data-agent-wizard-machine={machine.id}
  data-agent-wizard-machine-state={card.state}
  class={cn(
    "grid min-w-0 gap-2 rounded-xl bg-muted px-3 py-2.5",
    card.state === "offline" && "text-muted-foreground",
  )}
>
  <div class="flex min-w-0 items-center gap-2 text-sm">
    <Icon icon="app-laptop" class="size-4 shrink-0" />
    <h3 class="m-0 min-w-0 truncate text-sm font-medium">
      {machineLabel(machine.name, lang)}
    </h3>
    <span class="ml-auto shrink-0 text-xs text-muted-foreground"
      >{status()}</span
    >
  </div>
  {#if card.state === "ready"}<div class="grid grid-cols-2 gap-1.5">
      {#each card.agents.filter((agent) => agent.ok) as { kind } (kind)}<BringButton
          machine={machine.id}
          {kind}
          {bringing}
        />{/each}
    </div>{:else if card.state === "empty"}<p
      class="m-0 text-xs text-muted-foreground"
    >
      {text("addNoAi")}
    </p>{/if}
  {#if error}<p class="m-0 text-xs text-destructive-text" role="alert">
      {error}
    </p>{/if}
</section>
