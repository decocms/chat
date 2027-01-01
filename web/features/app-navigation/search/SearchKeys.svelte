<script lang="ts">
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { KEY_CLASS } from "./look";
  /** The keys of Cmd+K, at its foot on a computer. */
  let { lang }: { lang: HomeLanguage } = $props();
</script>

<div
  class="flex shrink-0 items-center gap-4 border-t border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground max-md:hidden"
>
  <span class="flex items-center gap-1.5"
    ><kbd class={KEY_CLASS}>↑</kbd><kbd class={KEY_CLASS}>↓</kbd>{homeText(
      lang,
      "searchMove",
    )}</span
  >
  <span class="flex items-center gap-1.5"
    ><kbd class={KEY_CLASS}>↵</kbd>{homeText(lang, "searchOpen")}</span
  >
  <span class="flex items-center gap-1.5"
    ><kbd class={KEY_CLASS}>Esc</kbd>{homeText(lang, "searchClose")}</span
  >
</div>
