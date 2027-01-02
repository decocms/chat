<script lang="ts">
  import type { Attachment } from "../../../../shared/room";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { externalFileURL } from "../../file-viewer/model";
  import type { AppsProps } from "../types";
  /** A room app is an HTML file: it opens alone in a new tab like any HTML, so its link can be sent (Gui #4273). */
  let {
    file,
    props,
    class: className,
  }: { file: Attachment; props: AppsProps; class: string } = $props();
  const href = () =>
    externalFileURL(
      { roomId: props.room.id, id: file.id },
      location.origin,
      false,
    );
</script>

<IconButton
  label={props.t("Abrir em outra aba")}
  tooltipSide="bottom"
  size="icon"
  class={className}
  href={href()}
  target="_blank"
  rel="noopener noreferrer"
  ><Icon icon="link-external-01" size={18} /></IconButton
>
