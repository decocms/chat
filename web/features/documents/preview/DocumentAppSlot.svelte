<script lang="ts">
  import { resizeDocumentApp, type DocumentAppMarker } from "../appMarkers";
  import type { DocumentAppSize } from "../appMarkers";
  import type { AppsProps } from "../../apps/types";
  import DeferredDocumentApp from "../DeferredDocumentApp.svelte";
  import type { DocumentScope } from "./scope.svelte";
  /** An app in the doc's text. Its size is in its marker, so a new size rewrites that line of the doc. */
  let {
    scope,
    apps,
    marker,
    source,
    current,
  }: {
    scope: DocumentScope;
    apps: AppsProps;
    marker: DocumentAppMarker;
    /** The doc's text that `marker` is in. */
    source: string;
    /** Whether the app with this key is still in the live text. */
    current: (key: string) => boolean;
  } = $props();
  const resize = (
    from: string,
    drawn: DocumentAppMarker,
    size: DocumentAppSize,
  ) => {
    const target = scope.current() ? scope.owner.target() : null;
    if (!target) return;
    const next = resizeDocumentApp(from, drawn, size);
    if (next !== null) scope.owner.rewrite(target, from, next);
  };
  const open = () => {
    if (scope.current()) scope.props.openApp?.(marker);
  };
</script>

<DeferredDocumentApp props={apps} {marker} {source} {current} {resize} {open} />
