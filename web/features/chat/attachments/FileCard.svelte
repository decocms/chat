<script lang="ts" module>
  /** The data attributes of the card and of its body button: what the tests look up. */
  const BESIDE = {
    card: { "data-html-file-card": true },
    body: { "data-file-open-beside": true },
  } as const;
  const VIEWER = {
    card: { "data-file-card": true },
    body: { "data-file-open": true },
  } as const;
</script>

<script lang="ts">
  import type { Attachment } from "../../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import AttachmentCard, { cardIconClass } from "../AttachmentCard.svelte";
  import { fileIcon, fileMeta, openFileLink } from "./files";
  /** A file as the card: the body opens it, beside the chat (`beside`) or in the viewer (or the browser, for what it
   *  can't show). Full screen and download are icons, so it holds at any width. */
  let {
    file,
    url,
    beside = false,
    actions,
    vb,
  }: {
    file: Attachment;
    url: string;
    beside?: boolean;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  const marks = () => (beside ? BESIDE : VIEWER);
  const meta = () =>
    beside && actions.sideFileName === file.name
      ? vb.t("aberto ao lado")
      : fileMeta(file);
  function open(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    if (!event.currentTarget.isConnected) return;
    if (beside) actions.openSideFile?.(file);
    else actions.openFile(file);
  }
  const expand = (event: MouseEvent) => openFileLink(event, file, actions);
</script>

<AttachmentCard
  {...marks().card}
  icon={fileIcon(file)}
  name={file.name}
  meta={meta()}
  openData={marks().body}
  {open}
>
  <!-- Expand is always the rightmost action, on files and on apps. -->
  {#snippet trailing()}<IconButton
      label={vb.t("Baixar")}
      data-file-download
      href={url}
      download={file.name}
      size="icon"
      class={cardIconClass}><Icon icon="download-01" size={18} /></IconButton
    ><IconButton
      label={vb.t("Abrir em tela cheia")}
      data-file-expand
      href={url}
      size="icon"
      class={cardIconClass}
      onclick={expand}><Icon icon="expand-01" size={18} /></IconButton
    >{/snippet}
</AttachmentCard>
