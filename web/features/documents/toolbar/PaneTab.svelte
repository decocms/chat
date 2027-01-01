<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import { paneIcons } from "../paneIcons";
  import type { DocumentPane } from "../types";
  import PaneCount from "./PaneCount.svelte";
  import type { PaneItem } from "./panes";
  /** One pane's button: an icon, and its name when there is room for it (else the name is its tooltip). */
  let {
    item,
    look,
    selected,
    disabled,
    title,
    count,
    onpick,
  }: {
    item: PaneItem;
    look: { compact: boolean; bare: boolean; labelled: boolean };
    selected: boolean;
    disabled: boolean;
    title: string | undefined;
    count: number | string | undefined;
    onpick: (pane: DocumentPane) => void;
  } = $props();
  /** `look.labelled`, as the last effect saw it. The tooltip reads this one: a tab that has the focus gets a blur also
   *  while it leaves the page, and a prop must not be read then (Svelte's `derived_inert`). */
  let named = $state.raw(untrack(() => look.labelled));
  $effect.pre(() => {
    named = look.labelled;
  });
  const size = () => {
    if (look.labelled) return look.bare ? "default" : "sm";
    return look.bare ? "icon" : "icon-sm";
  };
  // A tab in the top bar; a pressed button on the phone, where the panes are a toolbar.
  const aria = () =>
    look.compact
      ? { "aria-pressed": selected, tabindex: 0 }
      : {
          role: "tab",
          "aria-selected": selected,
          tabindex: selected ? 0 : -1,
        };
  const choose = (event: MouseEvent) => {
    event.stopPropagation();
    const { currentTarget } = event;
    if (currentTarget instanceof HTMLElement && currentTarget.isConnected)
      onpick(item.id);
  };
</script>

<Tooltip disabled={named}>
  <TooltipTrigger>
    {#snippet child({ props })}<Button
        {...props}
        {...aria()}
        size={size()}
        variant="ghost"
        {disabled}
        aria-label={look.labelled ? undefined : item.label}
        data-document-pane={item.id}
        {title}
        class={cn(
          "text-muted-foreground hover:text-foreground",
          selected && "bg-accent text-foreground",
          look.labelled && look.compact && "flex-1 justify-start",
        )}
        onclick={choose}
        ><Icon icon={paneIcons[item.id]} size={16} />{#if look.labelled}<span
            class="max-w-40 truncate">{item.label}</span
          >{/if}{#if count}<PaneCount {count} corner={look.bare} />{/if}</Button
      >{/snippet}
  </TooltipTrigger>
  <TooltipContent side="bottom">{item.label}</TooltipContent>
</Tooltip>
