<script lang="ts">
  import type { Snippet } from "svelte";
  import { listRowLeadClass, type ListRowVariants } from "./list-row";
  import { cn } from "./cn";

  /** What a list row shows: the lead, the title over the meta, and the trailing action. */
  let {
    lead,
    title,
    meta,
    trailing,
    variant,
  }: {
    /** An icon, an avatar or a project tile. */
    lead?: Snippet;
    title: string | Snippet;
    meta?: string | Snippet;
    /** An action or a value at the end of the row. */
    trailing?: Snippet;
    variant?: ListRowVariants["variant"];
  } = $props();
</script>

{#if lead}
  <span class={listRowLeadClass(variant)}>{@render lead()}</span>
{/if}
<div class="flex min-w-0 flex-1 flex-col gap-0.5">
  <span class={cn("truncate text-sm", variant === "divided" && "font-medium")}
    >{#if typeof title === "string"}{title}{:else}{@render title()}{/if}</span
  >
  {#if meta}
    <span
      class={cn(
        "truncate text-xs",
        variant === "divided"
          ? "text-muted-foreground"
          : "text-subtle-foreground",
      )}
      >{#if typeof meta === "string"}{meta}{:else}{@render meta()}{/if}</span
    >
  {/if}
</div>
{@render trailing?.()}
