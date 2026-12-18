<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { on } from "svelte/events";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import RoomSearchField from "../chat/RoomSearchField.svelte";
  import { NO_SEARCH, type SearchFilter } from "../chat/roomSearch";

  let {
    open,
    surface,
    value = $bindable(NO_SEARCH),
    placeholder,
    members,
    me,
    vb,
    onclose,
  }: {
    open: boolean;
    surface: HTMLElement | null;
    value: SearchFilter;
    placeholder: string;
    members: readonly string[];
    me: string;
    vb: ComponentProps<typeof RoomSearchField>["vb"];
    onclose: () => void;
  } = $props();

  $effect(() => {
    if (!open || !surface) return;
    return on(surface, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onclose();
    });
  });
</script>

<div
  data-inbox-search
  data-open={open || undefined}
  inert={!open}
  class={cn(
    "absolute top-1/2 right-3 z-10 flex h-8 min-w-0 -translate-y-1/2 items-center gap-1 overflow-hidden transition-[width,opacity] duration-[180ms] motion-reduce:transition-none",
    open
      ? "w-[calc(100%-1.5rem)] opacity-100"
      : "pointer-events-none w-8 opacity-0",
  )}
>
  <RoomSearchField
    {value}
    onchange={(next) => (value = next)}
    {members}
    {me}
    {placeholder}
    {vb}
    {onclose}
    focus={open}
    class="h-full min-w-0 flex-1 shrink px-2 [&_input]:min-w-12 [&_[data-search-person]]:min-w-11 [&_[data-search-person]]:shrink"
  />
  <IconButton
    label={vb.t("Fechar busca")}
    size="icon-sm"
    class="shrink-0 text-muted-foreground hover:text-foreground"
    onclick={onclose}><Icon icon="x" size={14} /></IconButton
  >
</div>
