<script lang="ts" module>
  /** An image, a PDF or an HTML page fills the stage edge to edge (the page and the PDF draw their own background). Every
   *  other kind (text, Markdown, CSV, audio, a download) sits on its own light panel on the stage, so it reads. */
  const FRAMED: readonly (string | undefined)[] = ["image", "pdf", "html"];
  const PANEL =
    "mx-2 mb-2 overflow-auto rounded-surface bg-background p-6 text-foreground md:mx-auto md:w-full md:max-w-5xl";
</script>

<script lang="ts">
  import type { RichActions } from "../../rich-text/types";
  import type { FileViewer, ViewerState } from "../session";
  import { kindOf } from "../view";
  import type { Zoom } from "../zoom.svelte";
  import FileContent from "./FileContent.svelte";
  import FileError from "./FileError.svelte";
  import FileNotices from "./FileNotices.svelte";
  import Truncated from "./Truncated.svelte";
  /** The opened file itself: what is happening to it, then its content or why there is none. */
  let {
    controller,
    view,
    lang,
    actions,
    zoom,
    onclose,
  }: {
    controller: FileViewer;
    view: ViewerState;
    lang: "pt" | "en";
    actions: RichActions;
    /** Full screen has one; beside the chat there is none. */
    zoom?: Zoom;
    onclose: () => void;
  } = $props();
  const panel = $derived(zoom && !FRAMED.includes(kindOf(view)));
</script>

{#if view.target}
  <div
    data-file-viewer
    data-file-id={view.target.id}
    class={["flex min-h-0 flex-1 flex-col gap-4", panel && PANEL]}
  >
    <FileNotices {controller} {view} {lang} />
    {#if view.phase === "error"}<FileError
        {controller}
        error={view.error}
        target={view.target}
        {lang}
      />{:else if view.content}
      {#key view.content.operation}<FileContent
          {controller}
          {view}
          content={view.content}
          target={view.target}
          {lang}
          {actions}
          {zoom}
          {onclose}
        />{/key}
      {#if view.content.truncated && view.content.kind !== "csv"}<Truncated
          {lang}
        />{/if}
    {/if}
  </div>
{/if}
