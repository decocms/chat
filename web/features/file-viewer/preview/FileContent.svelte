<script lang="ts">
  import { buttonVariants } from "../../../lib/studio/button";
  import RichContent from "../../rich-text/RichContent.svelte";
  import type { RichActions } from "../../rich-text/types";
  import { fileCaptions } from "../captions";
  import { viewerText } from "../copy";
  import { fileURL, type ViewerInput } from "../model";
  import { ownedActions } from "../ownedActions";
  import type { FileViewer, ViewerContent, ViewerState } from "../session";
  import { sourceMode } from "../sourceMode";
  import type { Zoom } from "../zoom.svelte";
  import CsvFile from "./CsvFile.svelte";
  import ViewerMedia from "./ViewerMedia.svelte";
  /** One read of the file, drawn by its kind. */
  const props: {
    controller: FileViewer;
    view: ViewerState;
    content: ViewerContent;
    target: ViewerInput;
    lang: "pt" | "en";
    actions: RichActions;
    zoom?: Zoom;
    onclose: () => void;
  } = $props();
  const kind = $derived(props.content.kind);
  const captions = $derived(
    kind === "audio"
      ? fileCaptions(props.view.room, props.target.id)
      : undefined,
  );
  const ready = () => props.controller.ready(props.content.operation);
  const failed = () => props.controller.mediaError(props.content.operation);
  const close = () => {
    if (props.controller.current(props.content.operation)) props.onclose();
  };
  const linkActions = () =>
    ownedActions(
      props.controller,
      props.content.operation,
      props.actions,
      props.onclose,
    );
</script>

{#if kind === "image" || kind === "audio" || kind === "html" || kind === "pdf"}<ViewerMedia
    content={props.content}
    name={props.view.name}
    zoom={props.zoom}
    {captions}
    captionsLabel={viewerText(props.lang, "transcript")}
    onready={ready}
    onerror={failed}
    onclose={close}
  />{:else if kind === "download"}<a
    href={fileURL(props.target)}
    target="_blank"
    rel="noopener noreferrer"
    class={buttonVariants()}>{viewerText(props.lang, "download")}</a
  >{:else if props.view.phase === "ready"}
  {#if kind === "markdown" && sourceMode.current === "code"}<pre
      data-file-source
      class="m-0 max-w-full overflow-auto whitespace-pre-wrap break-words font-mono text-sm">{props
        .content.text ?? ""}</pre>
  {:else if kind === "markdown" && props.view.room}<RichContent
      text={props.content.text ?? ""}
      room={props.view.room}
      actions={linkActions()}
      policy="file-preview"
      fileLabel={viewerText(props.lang, "file")}
      pageUrl={location.href}
    />
  {:else if kind === "csv"}<CsvFile
      text={props.content.text ?? ""}
      truncated={props.content.truncated}
      lang={props.lang}
    />
  {:else if kind === "text"}<pre
      class="m-0 max-w-full overflow-auto whitespace-pre-wrap break-words font-mono text-sm">{props
        .content.text}</pre>{/if}
{/if}
