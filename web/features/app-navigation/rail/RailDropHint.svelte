<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import type { MeResult } from "../../../../shared/schemas";
  import { dropHint } from "./drop";
  import type { createRailDrag } from "./drag.svelte";
  /** What a drop does now, beside the pointer. Positioned by the popover's floating layer at the pointer, each frame;
   *  it takes no focus or pointer. */
  let {
    drag,
    me,
    lang,
  }: {
    drag: ReturnType<typeof createRailDrag>;
    me: MeResult | null;
    lang: HomeLanguage;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const hint = $derived(dropHint(drag.moved, drag.shape, me, t));
  const keepFocus = (event: Event) => event.preventDefault();
</script>

{#if drag.active && hint}<Popover open>
    <PopoverContent
      customAnchor={drag.anchor}
      side="right"
      align="center"
      sideOffset={16}
      updatePositionStrategy="always"
      trapFocus={false}
      interactOutsideBehavior="ignore"
      escapeKeydownBehavior="ignore"
      onOpenAutoFocus={keepFocus}
      onCloseAutoFocus={keepFocus}
      data-rail-drop-hint
      role="status"
      class="pointer-events-none flex w-auto max-w-72 items-center gap-1.5 rounded-md border-0 bg-foreground px-2 py-1 font-sans text-xs font-medium text-background shadow-lg"
    >
      <Icon icon={hint.icon} class="size-3.5 shrink-0" /><span class="truncate"
        >{hint.text}</span
      >
    </PopoverContent>
  </Popover>{/if}
