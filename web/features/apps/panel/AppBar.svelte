<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import ShareButton from "../ShareButton.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import OpenInTab from "./OpenInTab.svelte";
  /** The bar over the open app. The panel draws a new one for each app and each reload. */
  let { panel, props }: { panel: AppsPanelView; props: AppsProps } = $props();
  const QUIET = "text-muted-foreground hover:text-foreground";
  // What this bar was drawn for: a press in a bar on its way out does nothing to the next app.
  const target = untrack(() => panel.target),
    revision = untrack(() => panel.revision),
    { owner } = untrack(() => panel);
  const onThisApp = (run: () => void) => (event: Event) =>
    panel.press(() => {
      if (target && owner.ownsTarget(target, revision)) run();
    })(event);
  const back = onThisApp(() => owner.back()),
    reload = onThisApp(() => owner.reload()),
    putInDocument = onThisApp(() => {
      if (target) props.putInDocument?.(target);
    }),
    pin = onThisApp(() => {
      if (panel.pinRef) owner.pin.toggle(panel.pinRef, props.request);
    });
  const expand = (event: Event) => panel.press(() => panel.expand(true))(event);
</script>

<header
  data-app-bar
  class="@container flex h-12 shrink-0 items-center gap-0.5 border-b border-border px-2"
>
  <IconButton
    label={props.t("Voltar para os apps")}
    tooltipSide="bottom"
    size="icon"
    onclick={back}><Icon icon="chevron-left" size={18} /></IconButton
  >
  <h2
    class="m-0 min-w-0 flex-1 truncate px-1 font-sans text-sm font-semibold tracking-normal"
    title={panel.title}
  >
    {panel.title}
  </h2>
  {#if props.share && panel.file}<ShareButton
      share={props.share}
      fileId={panel.file.id}
      tool={target?.tool ?? ""}
      t={props.t}
      labeled
    />{/if}
  <IconButton
    label={panel.pinned ? props.t("Desafixar") : props.t("Fixar na lateral")}
    tooltipSide="bottom"
    size="icon"
    class={panel.pinned ? "bg-muted text-foreground" : QUIET}
    disabled={panel.pinPhase !== "idle" || !panel.identity}
    aria-pressed={panel.pinned}
    onclick={pin}><Icon icon="pin-02" size={18} /></IconButton
  >{#if props.putInDocument}<IconButton
      label={props.t("Pôr no doc")}
      tooltipSide="bottom"
      size="icon"
      class={QUIET}
      onclick={putInDocument}><Icon icon="file-plus-02" size={18} /></IconButton
    >{/if}<IconButton
    label={props.t("Recarregar")}
    tooltipSide="bottom"
    size="icon"
    class={QUIET}
    onclick={reload}><Icon icon="refresh-cw-01" size={18} /></IconButton
  >{#if panel.file}<OpenInTab file={panel.file} {props} class={QUIET} />{/if}
  <span aria-hidden="true" class="mx-1 h-5 w-px bg-border"></span>
  <IconButton
    label={props.t("Expandir")}
    tooltipSide="bottom"
    size="icon"
    data-app-expand
    onclick={expand}><Icon icon="expand-01" size={18} /></IconButton
  >
</header>
