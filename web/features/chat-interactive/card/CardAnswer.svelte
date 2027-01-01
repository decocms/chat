<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { ButtonVariants } from "../../../lib/studio/button";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { CardBody } from "./cardBody.svelte";
  import { CARD_PILL, CARD_WRAP, quietPill } from "../pill";

  /** A button that answers the agent. Answered, or in someone else's question, it is a quiet pill: ✓ on the picked. */
  let {
    label,
    value,
    variant,
    body,
  }: {
    label: string;
    value: string;
    variant: ButtonVariants["variant"];
    body: CardBody;
  } = $props();
  const picked = $derived(body.answer?.text === value);
  const reply = (event: MouseEvent) => body.reply(value, event);
</script>

{#if body.actionable}<Button
    data-card-answer={value}
    class={CARD_PILL}
    size="sm"
    {variant}
    disabled={body.busy}
    onclick={reply}>{label}</Button
  >{:else}<span
    data-card-picked={picked ? value : undefined}
    class={cn(quietPill(picked), CARD_WRAP)}
    >{#if picked}<Icon icon="check" size={14} />{/if}{label}</span
  >{/if}
