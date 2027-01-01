<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { viewerText } from "../copy";
  import { externalFileURL, fileURL, type ViewerInput } from "../model";
  import type { FileViewer, ViewerState } from "../session";
  import { hasSourceView } from "../sourceMode";
  import SourceToggle from "../SourceToggle.svelte";
  import { stageTone } from "../stage";
  import VersionPicker from "../VersionPicker.svelte";
  import { isPinned, kindOf } from "../view";
  import { whenConnected } from "../whenConnected";
  /** The file's controls in the title bar: its view, its version, pin, open in a tab, download. */
  let {
    controller,
    view,
    target,
    lang,
    iosStandalone,
    onselect,
  }: {
    controller: FileViewer;
    view: ViewerState;
    target: ViewerInput;
    lang: "pt" | "en";
    iosStandalone: boolean;
    onselect?: (id: string) => void;
  } = $props();
  const text = (key: Parameters<typeof viewerText>[1]) => viewerText(lang, key);
  const pinned = $derived(isPinned(view));
  const togglePin = whenConnected(() => controller.togglePin());
</script>

{#if hasSourceView(kindOf(view))}<SourceToggle
    {lang}
    roomId={target.roomId}
  />{/if}
<VersionPicker {controller} {lang} {onselect} />
{#if view.file}<IconButton
    label={pinned ? text("unpin") : text("pin")}
    tooltipSide="bottom"
    size="icon"
    aria-pressed={pinned}
    class={pinned ? "bg-call-button text-call-foreground" : stageTone}
    disabled={view.pinPending}
    onclick={togglePin}><Icon icon="pin-02" size={18} /></IconButton
  >{/if}
<IconButton
  label={text("external")}
  tooltipSide="bottom"
  size="icon"
  class={stageTone}
  href={externalFileURL(target, location.origin, iosStandalone)}
  target="_blank"
  rel="noopener noreferrer"
  ><Icon icon="link-external-01" size={18} /></IconButton
>
<IconButton
  label={text("downloadImage")}
  tooltipSide="bottom"
  size="icon"
  class={stageTone}
  href={fileURL(target)}
  download={view.name}><Icon icon="download-01" size={18} /></IconButton
>
