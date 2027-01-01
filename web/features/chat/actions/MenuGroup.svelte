<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Action } from "./messageActions";
  let { actions, divided }: { actions: readonly Action[]; divided: boolean } =
    $props();
</script>

{#if divided}<DropdownMenuSeparator
  />{/if}{#each actions as action (action.key)}<DropdownMenuItem
    {...action.data}
    variant={action.key === "delete" ? "destructive" : "default"}
    onSelect={action.run}
    ><Icon icon={action.icon} />{action.label}</DropdownMenuItem
  >{/each}
