<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { viewerText } from "../copy";
  import type { FileViewer, ViewerState } from "../session";
  import { whenConnected } from "../whenConnected";
  /** Above the content: the versions and the file on their way, and what failed around them. */
  let {
    controller,
    view,
    lang,
  }: { controller: FileViewer; view: ViewerState; lang: "pt" | "en" } =
    $props();
  const text = (key: Parameters<typeof viewerText>[1]) => viewerText(lang, key);
  const retryIndex = whenConnected(() => controller.retryIndex());
</script>

{#if view.indexPending}<p
    role="status"
    class="m-0 text-sm text-muted-foreground"
  >
    {text("history")}
  </p>{/if}
{#if view.indexError}<div class="flex flex-wrap items-center gap-2">
    <p role="alert" class="m-0 text-sm text-destructive-text">
      {text("historyError")}
    </p>
    <Button variant="outline" onclick={retryIndex}
      >{text("retryHistory")}</Button
    >
  </div>{/if}
{#if view.pinError}<p role="alert" class="m-0 text-sm text-destructive-text">
    {text("pinError")}
  </p>{/if}
{#if view.phase === "loading"}<p
    role="status"
    class="m-0 text-muted-foreground"
  >
    {text("loading")}
  </p>{/if}
