<script lang="ts">
  import { viewerText } from "../copy";
  import type { ViewerState } from "../session";
  import { sentText, sizeText } from "../view";
  /** The line under the file: who sent it and when, its place among the thread's files, and its size. */
  let {
    view,
    lang,
    at,
    count,
  }: { view: ViewerState; lang: "pt" | "en"; at: number; count: number } =
    $props();
  const sent = () => sentText(view, lang);
  const size = $derived(sizeText(view.file?.size, lang));
  const place = () => ` · ${at + 1} ${viewerText(lang, "of")} ${count}`;
</script>

<p
  class="m-0 flex flex-wrap justify-between gap-2 px-3 py-2 text-xs text-call-muted-foreground"
>
  <span
    >{sent()}{#if count > 1 && at >= 0}
      {place()}{/if}</span
  >{#if size}<span>{size}</span>{/if}
</p>
