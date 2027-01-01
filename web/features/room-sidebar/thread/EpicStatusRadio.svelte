<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { epicStatusChoices } from "../model";
  /** A status in the phone's sheet. */
  let {
    choice,
    checked,
    t,
    pick,
  }: {
    choice: (typeof epicStatusChoices)[number];
    checked: boolean;
    t: (text: string) => string;
    pick: () => void;
  } = $props();
</script>

<Button
  variant="ghost"
  role="radio"
  aria-checked={checked}
  data-epic-status-choice={choice.value}
  class={cn(
    "h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal",
    checked && "font-semibold",
  )}
  onclick={pick}
  ><Icon icon={choice.icon} size={20} class={choice.text} /><span
    class="min-w-0 flex-1 truncate text-left">{t(choice.label)}</span
  >{#if checked}<Icon
      icon="check"
      size={20}
      class="text-foreground"
    />{/if}</Button
>
