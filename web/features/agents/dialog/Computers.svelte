<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { onThisComputer, type RunnerState } from "../runner";
  import type { WizardCard } from "../wizard";
  import type { AgentWizard } from "./agentDialog.svelte";
  import ComputerCard from "./ComputerCard.svelte";
  import { TEXT_LINK } from "./shape";
  /** Every computer of yours with each agent it can run. One that is off is one muted line, folded when there are more. */
  let {
    wizard,
    runner,
    lang,
    ago,
  }: {
    wizard: AgentWizard;
    runner: RunnerState;
    lang: "pt" | "en";
    ago: (ts: number) => string;
  } = $props();
  const text = (...args: Parameters<AgentWizard["text"]>) =>
    wizard.text(...args);
  const isOff = (card: WizardCard) => card.state === "offline";
  const off = () => wizard.cards.filter(isOff);
  const offCount = () => String(off().length);
  const offLabel = () => text("wizOffCount", { n: offCount() });
  const showsOff = () => wizard.showOff || off().length === 1;
</script>

{#snippet computer(card: WizardCard)}<ComputerCard
    {card}
    here={onThisComputer(runner, card.machine.id)}
    bringing={wizard.bringing}
    {lang}
    {text}
    {ago}
  />{/snippet}
{#each wizard.cards.filter((card) => !isOff(card)) as card (card.machine.id)}{@render computer(
    card,
  )}{/each}
{#if !wizard.cards.length}<section
    data-agent-wizard-noapp
    class="grid gap-1 rounded-xl bg-muted px-3 py-2.5"
  >
    <h3 class="m-0 text-sm font-medium">{text("addNoComputer")}</h3>
    <p class="m-0 text-xs text-muted-foreground">
      {text("addNoComputerSub")}
      <a
        href="/download"
        target="_blank"
        rel="noopener noreferrer"
        class={TEXT_LINK}>{text("wizDownload")}</a
      >
    </p>
  </section>{/if}
{#if off().length > 1}<button
    type="button"
    data-agent-wizard-off
    aria-expanded={wizard.showOff}
    class="flex w-max shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1 py-0.5 font-sans text-xs text-muted-foreground hover:text-foreground"
    onclick={wizard.toggleOff}
    ><Icon
      icon={wizard.showOff ? "chevron-down" : "chevron-right"}
      class="size-4"
    />{offLabel()}</button
  >{/if}
{#if showsOff()}{#each off() as card (card.machine.id)}{@render computer(
      card,
    )}{/each}{/if}
