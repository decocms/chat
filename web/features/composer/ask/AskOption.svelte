<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Translate } from "../../../lib/translate";
  import { rowLabel } from "./rows";
  import type { AskSlider } from "./slider.svelte";
  /** One numbered option of the open request: a click, its number, or Enter on the focused one picks it. */
  let {
    slider,
    index,
    sending,
    t,
  }: {
    slider: AskSlider;
    index: number;
    sending: boolean;
    t: Translate;
  } = $props();
  const answers = $derived(slider.answers);
  const row = $derived(answers.rows[index]);
  const on = $derived(answers.on(index));
  /** "Outra coisa…" is a button; the others are the choices. */
  const role = () =>
    row?.kind === "type"
      ? undefined
      : answers.choices?.multi
        ? "checkbox"
        : "radio";
  const focused = () => slider.focus.at === index;
  const hold = () => slider.focus.hold(index);
  const choose = () => answers.choose(index);
</script>

{#if row}<button
    type="button"
    role={role()}
    aria-checked={role() ? on : undefined}
    data-ask-option={index}
    data-ask-always={row.kind === "always" ? "" : undefined}
    tabindex={focused() ? 0 : -1}
    disabled={sending}
    onfocus={hold}
    onclick={choose}
    class={cn(
      "group flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left font-sans text-sm text-foreground transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60 md:min-h-9",
      on
        ? "border-primary bg-primary/10"
        : "border-transparent bg-background hover:border-border",
      focused() && "border-border",
    )}
    ><span
      aria-hidden="true"
      class={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-md border border-border text-xs tabular-nums",
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "text-muted-foreground",
      )}
      >{#if on}<Icon icon="check" size={12} />{:else if index < 9}{index +
          1}{/if}</span
    ><span class="min-w-0 flex-1 break-words"
      >{rowLabel(row, answers.choices, answers.rule, t)}</span
    ></button
  >{/if}
