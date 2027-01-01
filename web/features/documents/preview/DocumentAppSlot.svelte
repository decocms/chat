<script lang="ts">
  import { resizeDocumentApp, type DocumentAppMarker } from "../appMarkers";
  import type { DocumentAppSize } from "../appMarkers";
  import type { AppsProps } from "../../apps/types";
  import DeferredDocumentApp from "../DeferredDocumentApp.svelte";
  import type { AppTarget } from "../../apps/model";
  /** An app in the doc's text. Its size is in its marker, so a new size rewrites that line of the doc. */
  let {
    apps,
    marker,
    source,
    current,
    onopen,
    onrewrite,
  }: {
    apps: AppsProps;
    marker: DocumentAppMarker;
    /** The doc's text that `marker` is in. */
    source: string;
    /** Whether the app with this key is still in the live text. */
    current: (key: string) => boolean;
    onopen: (target: AppTarget) => void;
    /** The second text in place of the first. */
    onrewrite: (from: string, next: string) => void;
  } = $props();
  const resize = (
    from: string,
    drawn: DocumentAppMarker,
    size: DocumentAppSize,
  ) => {
    const next = resizeDocumentApp(from, drawn, size);
    if (next !== null) onrewrite(from, next);
  };
  const open = () => onopen(marker);
</script>

<DeferredDocumentApp props={apps} {marker} {source} {current} {resize} {open} />
