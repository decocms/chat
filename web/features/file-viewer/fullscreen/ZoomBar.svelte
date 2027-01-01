<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { viewerText } from "../copy";
  import { stageDividerClass, stageTone } from "../stage";
  import { zoomLabel } from "../zoom";
  import type { Zoom } from "../zoom.svelte";
  /** The image's zoom in the title bar. On a phone, a pinch and a tap do it. */
  let { zoom, lang }: { zoom: Zoom; lang: "pt" | "en" } = $props();
  const text = (key: Parameters<typeof viewerText>[1]) => viewerText(lang, key);
  const out = () => zoom.by(0.8);
  const closer = () => zoom.by(1.25);
  const label = () =>
    (zoom.view && zoomLabel(zoom.view)) ?? viewerText(lang, "fitLabel");
</script>

<div class="flex items-center gap-1 max-md:hidden">
  <IconButton
    label={text("zoomOut")}
    tooltipSide="bottom"
    size="icon"
    class={stageTone}
    disabled={zoom.fitted}
    onclick={out}><Icon icon="minus" size={18} /></IconButton
  ><Button
    variant="ghost"
    size="sm"
    class="min-w-14 text-call-muted-foreground tabular-nums hover:bg-call-button-hover hover:text-call-foreground"
    title={text("fit")}
    onclick={zoom.toggle}>{label()}</Button
  ><IconButton
    label={text("zoomIn")}
    tooltipSide="bottom"
    size="icon"
    class={stageTone}
    onclick={closer}><Icon icon="plus" size={18} /></IconButton
  ><IconButton
    label={text("fit")}
    tooltipSide="bottom"
    size="icon"
    class={stageTone}
    disabled={zoom.fitted}
    onclick={zoom.fit}><Icon icon="expand-01" size={18} /></IconButton
  ><span class={stageDividerClass}></span>
</div>
