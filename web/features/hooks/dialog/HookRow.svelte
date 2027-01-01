<script lang="ts">
  import type { Snippet } from "svelte";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Hook } from "../api";

  /** A webhook of the list. Its card (`children`) opens under it. */
  let {
    hook,
    open,
    summary,
    ontoggle,
    children,
  }: {
    hook: Hook;
    open: boolean;
    summary: string;
    ontoggle: (id: string) => void;
    children: Snippet;
  } = $props();
  const text = $props.id();
  const toggle = () => ontoggle(hook.id);
</script>

<li
  data-hook={hook.id}
  data-open={open ? "" : undefined}
  class="grid gap-3 rounded-lg border border-border p-3"
>
  <button
    type="button"
    data-hook-toggle={hook.id}
    aria-expanded={open}
    aria-labelledby={text}
    class="flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left font-sans text-foreground"
    onclick={toggle}
  >
    <Avatar subject={{ kind: "bot", picture: hook.avatar_url }} size="base" />
    <span id={text} class="min-w-0 flex-1">
      <span class="block truncate text-sm font-medium">{hook.name}</span>
      <span class="block truncate text-xs text-muted-foreground">{summary}</span
      >
    </span>
    <Icon icon={open ? "chevron-up" : "chevron-down"} size={16} />
  </button>
  {#if open}{@render children()}{/if}
</li>
