<script lang="ts">
  import { mergeProps } from "bits-ui";
  import TapTooltip from "../../../lib/components/TapTooltip.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import ChoiceLabel, { isCut } from "./ChoiceLabel.svelte";
  import { pill } from "../pill";

  /** An option to pick: a radio, or a checkbox when the question takes more than one. */
  let {
    label,
    on,
    multi,
    unmarked = false,
    onpick,
  }: {
    label: string;
    on: boolean;
    multi: boolean;
    /** "Outro…" has no ✓: a person read it as answered. */
    unmarked?: boolean;
    onpick: () => void;
  } = $props();
  const picking = { onclick: () => onpick() };
</script>

{#snippet option(props: Record<string, unknown>)}<button
    {...mergeProps(props, picking)}
    type="button"
    role={multi ? "checkbox" : "radio"}
    aria-checked={on}
    class={cn(pill(on ? "primary" : "outline"), "min-w-0 justify-start")}
    >{#if on && !unmarked}<Icon icon="check" size={14} />{/if}<ChoiceLabel
      {label}
    /></button
  >{/snippet}<TapTooltip {label} show={isCut} trigger={option} />
