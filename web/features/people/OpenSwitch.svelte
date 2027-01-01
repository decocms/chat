<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Switch from "../../lib/studio/Switch.svelte";

  /** A switch that says who may walk into the room, and why it did not change. */
  let {
    label,
    checked,
    disabled,
    busy,
    error,
    onchange,
    explain,
  }: {
    label: string;
    checked: boolean;
    disabled: boolean;
    busy: boolean;
    error: string;
    onchange: (open: boolean) => void;
    /** The line under the label. */
    explain?: Snippet;
  } = $props();
  const id = $props.id();
</script>

<label for={id} class="flex min-h-10 cursor-pointer items-center gap-2">
  <Icon icon="users-01" size={16} class="shrink-0 text-muted-foreground" />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate">{label}</span>
    {@render explain?.()}
  </span>
  <Switch
    {id}
    {checked}
    {disabled}
    aria-busy={busy || undefined}
    onCheckedChange={onchange}
  />
</label>
{#if error}<p role="alert" class="m-0 pb-2 text-xs text-destructive-text">
    {error}
  </p>{/if}
