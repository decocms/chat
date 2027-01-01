<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { fileURL } from "../../file-viewer/model";
  import { stageTone } from "../../file-viewer/stage";
  import StageDialog from "../../file-viewer/StageDialog.svelte";
  import AppFrame from "../AppFrame.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import OpenInTab from "./OpenInTab.svelte";
  /** The open app's only frame: in the panel, or in full screen in the same StageDialog an image, a PDF or an HTML
   *  file opens in. Full screen ends with the app: Esc, close, or another app. */
  let { panel, props }: { panel: AppsPanelView; props: AppsProps } = $props();
  const close = () => panel.expand(false);
  const download = (id: string) => fileURL({ roomId: props.room.id, id });
</script>

{#if panel.expanded}<StageDialog
    open
    data-app-stage
    title={panel.title}
    closeLabel={props.t("Fechar")}
    onclose={close}
  >
    {#snippet actions()}
      {#if panel.file}<OpenInTab
          file={panel.file}
          {props}
          class={stageTone}
        /><IconButton
          label={props.t("Baixar")}
          tooltipSide="bottom"
          size="icon"
          class={stageTone}
          href={download(panel.file.id)}
          download={panel.file.name.slice(5)}
          ><Icon icon="download-01" size={18} /></IconButton
        >{/if}
    {/snippet}
    <AppFrame {props} requireOpeningConsent={panel.asksConsent} />
  </StageDialog>{:else}<AppFrame
    {props}
    requireOpeningConsent={panel.asksConsent}
  />{/if}
