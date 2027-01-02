<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { AppTarget } from "../../apps/model";
  import { fileIcon } from "../../chat/attachments/files";
  import { STRIP, STRIP_ITEM } from "../look";
  import { sameApp, type StripItem } from "./items";
  /** What a thread has (its files and apps), or what its room pinned (apps), in one row at the top of a phone's room. It
   *  scrolls to the side. With nothing to show it is not there. */
  let {
    label,
    items,
    openApp = null,
    onopen,
  }: {
    /** The row's name for a screen reader. */
    label: string;
    items: readonly StripItem[];
    /** The app on screen now. */
    openApp?: AppTarget | null;
    onopen(item: StripItem, trigger: HTMLElement): void;
  } = $props();
  const open =
    (item: StripItem) =>
    ({ currentTarget }: { currentTarget: HTMLElement }) =>
      onopen(item, currentTarget);
  const shown = (item: StripItem) =>
    item.kind === "app" && sameApp(item.app, openApp);
</script>

{#if items.length}<nav data-phone-strip aria-label={label} class={STRIP}>
    {#each items as item (item.id)}<Button
        variant="ghost"
        data-phone-strip-item={item.kind}
        aria-current={shown(item) ? "true" : undefined}
        class={STRIP_ITEM}
        onclick={open(item)}
        ><span
          ><Icon
            icon={item.kind === "app" ? "grid-01" : fileIcon(item.file)}
            size={16}
            class="size-4 text-muted-foreground"
          /><span class="truncate">{item.label}</span
          >{#if item.kind === "file" && item.count > 1}<span
              class="text-xs text-muted-foreground">v{item.count}</span
            >{/if}</span
        ></Button
      >{/each}
  </nav>{/if}
