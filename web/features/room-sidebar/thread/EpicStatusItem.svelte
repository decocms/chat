<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { epicStatusChoices } from "../model";
  /** A status in the computer's menu. */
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

<DropdownMenuItem
  data-epic-status-choice={choice.value}
  class={cn(checked && "font-semibold")}
  onSelect={pick}
  ><Icon icon={choice.icon} class={choice.text} />{t(
    choice.label,
  )}{#if checked}<Icon
      icon="check"
      class="ml-auto text-foreground"
    />{/if}</DropdownMenuItem
>
