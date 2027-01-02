<script lang="ts">
  import type { ViewerContent } from "../session";
  import type { Zoom } from "../zoom.svelte";
  import AudioFile from "./AudioFile.svelte";
  import HtmlFile from "./HtmlFile.svelte";
  import PdfFile from "./PdfFile.svelte";
  import PlainImage from "./PlainImage.svelte";
  import ZoomImage from "./ZoomImage.svelte";
  /** What the browser draws by itself from the file's address: an image, a sound, an HTML page or a PDF. */
  let {
    content,
    name,
    zoom,
    captions,
    captionsLabel,
    onready,
    onerror,
    onclose,
  }: {
    content: ViewerContent;
    name: string;
    /** Full screen: an image fills its box and zooms. */
    zoom?: Zoom;
    /** What is said in a sound (a WebVTT address), when the app has its words. */
    captions?: string;
    captionsLabel: string;
    onready: () => void;
    onerror: () => void;
    onclose: () => void;
  } = $props();
</script>

{#if content.kind === "image" && zoom?.view}<ZoomImage
    src={content.url}
    alt={name}
    bind:zoom={zoom.view}
    {onready}
    {onerror}
  />{:else if content.kind === "image"}<PlainImage
    src={content.url}
    alt={name}
    {onready}
    {onerror}
  />{:else if content.kind === "audio"}<AudioFile
    src={content.url}
    {name}
    {captions}
    {captionsLabel}
    {onready}
    {onerror}
  />{:else if content.kind === "html"}<HtmlFile
    src={content.url}
    {name}
    {onready}
    {onerror}
    {onclose}
  />{:else if content.kind === "pdf"}<PdfFile
    src={content.url}
    {name}
    {onready}
    {onerror}
  />{/if}
