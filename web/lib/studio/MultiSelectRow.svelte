<script lang="ts">
  import Checkbox from "./Checkbox.svelte";
  import CommandItem from "./CommandItem.svelte";
  import Icon from "./Icon.svelte";
  import type { IconName } from "./icons";

  /** One row of an open MultiSelect. The row and its checkbox both toggle it. */
  let {
    label,
    icon,
    checked,
    ontoggle,
  }: {
    label: string;
    icon?: IconName;
    checked: boolean;
    ontoggle: () => void;
  } = $props();

  // The checkbox reports its own click, so the row must not see it too.
  const stop = (event: Event) => event.stopPropagation();
</script>

<CommandItem onSelect={ontoggle} class="cursor-pointer">
  <div class="flex items-center w-full">
    <Checkbox
      bind:checked={() => checked, () => {}}
      onCheckedChange={ontoggle}
      class="mr-2 [&_svg]:!text-primary-foreground"
      onclick={stop}
    />
    {#if icon}
      <Icon {icon} class="mr-2 h-4 w-4 text-muted-foreground" />
    {/if}
    <span>{label}</span>
  </div>
</CommandItem>
