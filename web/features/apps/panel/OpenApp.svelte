<script lang="ts">
  import PaneLoading from "../../../lib/components/PaneLoading.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppsProps } from "../types";
  import AppBar from "./AppBar.svelte";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import AppView from "./AppView.svelte";
  import ReadFailure from "./ReadFailure.svelte";
  /** One app: its bar, and its frame in the panel or in full screen. */
  let { panel, props }: { panel: AppsPanelView; props: AppsProps } = $props();
  const reading = () =>
    panel.loading ||
    (!panel.error && (panel.connections === null || !props.room.filesAll));
  const back = (event: Event) => panel.press(panel.owner.back)(event);
</script>

{#key panel.revision}<AppBar {panel} {props} />{/key}
<ReadFailure {panel} t={props.t} fallback="Não deu para carregar os apps." />
{#if panel.identity && panel.connections !== null}{#key panel.identity + ":" + panel.revision}<AppView
      {panel}
      {props}
    />{/key}
{:else if reading()}<PaneLoading label={props.t("Carregando…")} />
{:else}<div class="space-y-2">
    <p role="alert">
      {props.t("Você não tem acesso a esse app.")}
    </p>
    <Button onclick={back}>← Apps</Button>
  </div>{/if}
