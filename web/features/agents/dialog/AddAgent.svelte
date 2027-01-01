<script lang="ts">
  import type { Snippet } from "svelte";
  import DialogDescription from "../../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import PromptLine from "../../welcome/PromptLine.svelte";
  import AgentTutorial from "../AgentTutorial.svelte";
  import type { AgentWizard } from "./agentDialog.svelte";
  import { TEXT_LINK } from "./shape";
  /** Both ways to add fill the same box: the title on top, what you do in the middle (it scrolls), the other way at the
   *  foot. */
  let {
    wizard,
    prompt,
    lang,
    phone,
    computers,
    queuePanel,
  }: {
    wizard: AgentWizard;
    prompt: string;
    lang: "pt" | "en";
    phone: boolean;
    /** Your computers, for the way that is not the prompt. */
    computers: Snippet;
    queuePanel?: Snippet;
  } = $props();
  const byPrompt = $derived(wizard.step === "prompt");
  const promptHelp = () => (phone ? "addPromptPhone" : "addPrompt");
</script>

<div class="grid shrink-0 gap-1 pr-9">
  <DialogTitle>{wizard.text("connectAgent")}</DialogTitle>
  <DialogDescription
    >{wizard.text(byPrompt ? promptHelp() : "addPick")}</DialogDescription
  >
</div>
<div
  data-agent-wizard-step={wizard.step}
  class="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1"
>
  {#if byPrompt}
    <AgentTutorial {lang} {prompt} />
    <PromptLine
      {lang}
      {prompt}
      box
      bind:copied={wizard.copied}
      share={phone ? wizard.text("addSend") : ""}
    />
  {:else}
    {@render computers()}
  {/if}
  {@render queuePanel?.()}
</div>
<div
  data-agent-wizard-foot
  class="flex min-h-7 shrink-0 items-center justify-between gap-3"
>
  <!-- One button for both ways, so it keeps the focus. -->
  <button
    type="button"
    data-agent-way={byPrompt ? "bring" : "prompt"}
    disabled={wizard.bringing.busy}
    class={TEXT_LINK}
    onclick={wizard.otherWay}
    >{wizard.text(byPrompt ? "addUseComputers" : "addUsePrompt")}</button
  >{#if byPrompt && wizard.copied === "done"}<span
      role="status"
      class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
      ><Spinner size="2xs" /><span class="truncate"
        >{wizard.text("addWaiting")}</span
      ></span
    >{/if}
</div>
