<script lang="ts">
  import Button from "./Button.svelte";
  import type { ButtonVariants } from "./button";
  import DropdownMenu from "./DropdownMenu.svelte";
  import DropdownMenuContent from "./DropdownMenuContent.svelte";
  import DropdownMenuTrigger from "./DropdownMenuTrigger.svelte";
  import Icon from "./Icon.svelte";
  import { splitFocusRing, type SplitButtonMenuItem } from "./split-button";
  import SplitButtonMenuEntry from "./SplitButtonMenuEntry.svelte";
  import { cn } from "./cn";

  /** The chevron half of a SplitButton and its menu. */
  let {
    items,
    label,
    variant,
    size,
  }: {
    items: SplitButtonMenuItem[];
    label: string;
    variant: ButtonVariants["variant"];
    size: ButtonVariants["size"];
  } = $props();
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}
      <Button
        {...props}
        type="button"
        {variant}
        {size}
        aria-label={label}
        class={cn("has-[>svg]:px-2", splitFocusRing(variant))}
      >
        <Icon icon="chevron-down" class="size-3.5" />
      </Button>
    {/snippet}
  </DropdownMenuTrigger>
  <!-- Radix removes the focused panel's outline itself. -->
  <DropdownMenuContent align="end" class="outline-none">
    {#each items as item (item.key)}
      <SplitButtonMenuEntry {item} />
    {/each}
  </DropdownMenuContent>
</DropdownMenu>
