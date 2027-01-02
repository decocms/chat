<script lang="ts">
  import type { Snippet } from "svelte";
  import DropdownMenuGroup from "../../../lib/studio/DropdownMenuGroup.svelte";
  import DropdownMenuLabel from "../../../lib/studio/DropdownMenuLabel.svelte";

  const {
    id,
    label,
    children,
  }: {
    id: "status" | "thread" | "call" | "panes";
    label?: string;
    children: Snippet;
  } = $props();
</script>

<DropdownMenuGroup data-phone-more-section={id}
  >{#if label}<DropdownMenuLabel class="text-xs text-muted-foreground"
      >{label}</DropdownMenuLabel
    >{/if}{@render children()}</DropdownMenuGroup
>
