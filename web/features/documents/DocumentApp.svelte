<script lang="ts" module>
  const IN_DOC =
    "-mx-4 my-3 w-[calc(100%+2rem)] min-w-0 max-w-none overflow-hidden border-y border-border";
  const IN_MESSAGE =
    "my-2 w-full min-w-0 overflow-hidden rounded-control border border-border";
  const HEIGHT = {
    p: "flex h-60 flex-col",
    m: "flex h-[420px] flex-col",
    g: "flex h-[680px] flex-col",
  };
</script>

<script lang="ts">
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import AppFrame from "../apps/AppFrame.svelte";
  import { appIdentity } from "../apps/model";
  import type { AppsProps } from "../apps/types";
  import { errorText } from "../snackbar/errors";
  import type { DocumentAppMarker, DocumentAppSize } from "./appMarkers";
  import AppSize from "./preview/AppSize.svelte";
  import { createEmbeddedApp } from "./preview/embeddedApp.svelte";
  import { whenConnected } from "./panel/connected";
  const doc: {
    props: AppsProps;
    marker: DocumentAppMarker;
    source: string;
    current(key: string): boolean;
    /** None: in a message, whose size its author changes by editing the marker (no Tamanho select). */
    resize?(
      source: string,
      marker: DocumentAppMarker,
      size: DocumentAppSize,
    ): void;
    open(): void;
  } = $props();
  const app = createEmbeddedApp(() => doc);
  const ownerState = app.owner.state;
  const view = $derived($ownerState);
  const identity = $derived(
    view.room && view.connections !== null
      ? appIdentity(view.room, view.connections, app.target)
      : null,
  );
  const t = (key: string) => doc.props.t(key);
  const loading = () => view.loading || view.connections === null;
  const problem = () =>
    (view.error && t(errorText(view.error, "Não deu para abrir o app."))) ||
    t("Você não tem acesso a esse app.");
  const open = whenConnected(() => {
    if (app.inText()) doc.open();
  });
  const retry = whenConnected(() => {
    if (app.inText()) app.retry();
  });
  const resizeFrom =
    (source: string, marker: DocumentAppMarker) => (size: DocumentAppSize) => {
      if (app.inText()) doc.resize?.(source, marker, size);
    };
</script>

<section data-document-app class={doc.resize ? IN_DOC : IN_MESSAGE}>
  <!-- Edge to edge in the doc (its body pads 1rem): the app gets the doc's whole width (Gui #3115). -->
  <header class="flex items-center gap-2 bg-muted px-4 py-1.5">
    <b class="min-w-0 flex-1 truncate">{doc.marker.tool}</b>
    {#if doc.resize}{#key doc.source}<Snapshot
          value={{ source: doc.source, marker: doc.marker }}
          >{#snippet children({ source, marker })}<AppSize
              size={marker.size}
              onsize={resizeFrom(source, marker)}
              {t}
            />{/snippet}</Snapshot
        >{/key}{/if}
    <IconButton label={t("Abrir no painel Apps")} onclick={open}
      ><Icon icon="link-external-01" /></IconButton
    >
  </header>
  <div class={HEIGHT[doc.marker.size]}>
    {#if identity}{#key identity + ":" + view.frameRevision}<AppFrame
          props={app.frameProps}
          inline
        />{/key}
    {:else if loading()}<p role="status" class="p-3">
        {t("Carregando…")}
      </p>
    {:else}<div class="p-3">
        <p role="alert">{problem()}</p>
        <Button onclick={retry}>{t("Tentar de novo")}</Button>
      </div>{/if}
  </div>
</section>
