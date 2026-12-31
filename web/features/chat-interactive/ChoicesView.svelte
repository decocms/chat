<script lang="ts">
  import ChoiceAnswered from "./ChoiceAnswered.svelte";
  import { createChoosing } from "./choosing.svelte";
  import ChoicePicker from "./ChoicePicker.svelte";
  import ChoiceQuiet from "./ChoiceQuiet.svelte";
  import type { ChoicesProps } from "./types";
  import { closedText, waitingForText } from "./words";

  /** An agent's question. The options are real buttons in every state: yours to pick (they fill the reply box), the one
   *  picked (filled, ✓), or someone else's question (disabled, with whose it is under them). */
  const props: ChoicesProps = $props();
  const choosing = createChoosing(() => props);
</script>

<div data-choices class="space-y-2 font-sans text-sm text-foreground">
  {#if choosing.answer}<ChoiceAnswered
      options={props.choices.options}
      answer={choosing.answer.text}
      t={props.vb.t}
    />
  {:else if choosing.actionable}<ChoicePicker
      choices={props.choices}
      {choosing}
      t={props.vb.t}
    />
  {:else}<div class="flex flex-wrap gap-2" aria-disabled="true">
      {#each props.choices.options as label, index (index)}<ChoiceQuiet
          {label}
          on={false}
        />{/each}
    </div>
    <small class="block text-muted-foreground"
      >{props.choices.closed
        ? closedText(props.choices, props.vb.t)
        : waitingForText(
            props.vb.name(props.message.author),
            props.vb.t,
          )}</small
    >{/if}
</div>
