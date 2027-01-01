<script lang="ts">
  import type { RichActions } from "../../rich-text/types";
  import { viewerText } from "../copy";
  import FilePreview from "../preview/FilePreview.svelte";
  import type { FileViewer, ViewerState } from "../session";
  import StageDialog from "../StageDialog.svelte";
  import { canShow, filesAlong, kindOf } from "../view";
  import { createZoom } from "../zoom.svelte";
  import FileFacts from "./FileFacts.svelte";
  import FileTools from "./FileTools.svelte";
  import { stageKeys } from "./stageKeys";
  import StepButton from "./StepButton.svelte";
  import ZoomBar from "./ZoomBar.svelte";
  /** Every file opens full screen in the one StageDialog (an image also with zoom), with ←/→ through the files of its
   *  kind in its thread (Gimenes #5961, option B). One title bar holds every control, so all have the same size. */
  const props: {
    controller: FileViewer;
    view: ViewerState;
    lang: "pt" | "en";
    actions: RichActions;
    iosStandalone: boolean;
    onselect?: (id: string) => void;
    onclose: () => void;
  } = $props();
  const image = $derived(kindOf(props.view) === "image");
  const zoom = createZoom(() => ({ file: props.view.target?.id, image }));
  const along = $derived(filesAlong(props.view));
  const go = (step: number) => {
    const file = along.at < 0 ? undefined : along.files[along.at + step],
      roomId = props.view.room?.id;
    if (file && roomId)
      props.controller.open({ roomId, id: file.id, metadata: file });
  };
  const returnFocus = (event: Event) => {
    const target = props.controller.returnFocus();
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus();
  };
</script>

<StageDialog
  open={canShow(props.view)}
  title={props.view.name || "File"}
  titleOnPhone={false}
  closeLabel={viewerText(props.lang, "close")}
  onclose={props.onclose}
  data-image-preview={image || undefined}
  data-file-stage
  onkeydown={stageKeys(zoom, go)}
  onCloseAutoFocus={returnFocus}
>
  {#snippet actions()}
    {#if zoom.view}<ZoomBar {zoom} lang={props.lang} />{/if}
    {#if props.view.target}<FileTools
        controller={props.controller}
        view={props.view}
        target={props.view.target}
        lang={props.lang}
        iosStandalone={props.iosStandalone}
        onselect={props.onselect}
      />{/if}
  {/snippet}
  <div class="relative flex min-h-0 flex-1 flex-col md:px-14">
    <FilePreview
      controller={props.controller}
      view={props.view}
      lang={props.lang}
      actions={props.actions}
      {zoom}
      onclose={props.onclose}
    />
    {#if along.at > 0}<StepButton
        lang={props.lang}
        {image}
        step={-1}
        onstep={go}
      />{/if}
    {#if along.at >= 0 && along.at < along.files.length - 1}<StepButton
        lang={props.lang}
        {image}
        step={1}
        onstep={go}
      />{/if}
  </div>
  <FileFacts
    view={props.view}
    lang={props.lang}
    at={along.at}
    count={along.files.length}
  />
</StageDialog>
