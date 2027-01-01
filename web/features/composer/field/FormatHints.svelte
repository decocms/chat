<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import { shortcutHints } from "../markdownShortcuts";
  /** The formatting shortcuts, shown while you select text: nobody found them with no hint (#484). Desktop with a mouse
   *  only: a phone has no ⌘ or Ctrl keys. */
  let { t }: { t: Translate } = $props();
  const hints = shortcutHints();
</script>

<div
  data-format-hints
  class="pointer-events-none absolute bottom-full left-0 z-10 mb-2 hidden items-center gap-3 rounded-lg border border-border bg-popover px-2 py-1 text-xs whitespace-nowrap text-muted-foreground shadow-sm transition-opacity duration-150 starting:opacity-0 md:pointer-fine:flex"
>
  {#each hints as hint (hint.keys)}<span
      ><span class="font-medium text-foreground">{hint.keys}</span>
      {t(hint.label)}</span
    >{/each}
</div>
