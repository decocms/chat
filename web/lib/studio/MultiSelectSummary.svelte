<script lang="ts">
  import Badge from "./Badge.svelte";
  import Icon from "./Icon.svelte";
  import { optionOf, type Option } from "./multi-select";

  /** What the closed MultiSelect shows: the first picks as badges and how many more there are, or the placeholder. */
  let {
    options,
    selected,
    maxCount,
    placeholder,
  }: {
    options: Option[];
    selected: string[];
    maxCount: number;
    placeholder: string;
  } = $props();
</script>

{#if selected.length > 0}
  <div class="flex items-center justify-between w-full min-w-0">
    <div class="flex items-center gap-1 min-w-0 flex-1">
      {#each selected.slice(0, maxCount) as value (value)}
        {@const option = optionOf(options, value)}
        <Badge variant="outline" size="lg" class="bg-card max-w-28">
          {#if option?.icon}
            <Icon icon={option.icon} class="h-3 w-3 shrink-0" />
          {/if}
          <span class="truncate">{option?.label}</span>
        </Badge>
      {/each}
      {#if selected.length > maxCount}
        <Badge variant="outline" size="lg" class="bg-card flex-shrink-0">
          +{selected.length - maxCount}
        </Badge>
      {/if}
    </div>
    <div class="flex items-center shrink-0 ml-2">
      <Icon
        icon="chevron-down"
        class="text-muted-foreground size-3.5 shrink-0"
      />
    </div>
  </div>
{:else}
  <div class="flex w-full items-center justify-between gap-2">
    <span class="text-subtle-foreground pl-1.5 text-sm">
      {placeholder}
    </span>
    <Icon icon="chevron-down" class="text-muted-foreground size-3.5 shrink-0" />
  </div>
{/if}
