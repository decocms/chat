<script lang="ts">
  // One card for an app in a message: an uploaded room app (apps/<name>.html, Attachments.svelte) and the card that
  // app_open posts (a room app or a connection's app, shared/appCard.ts). The body opens it beside the chat; the icons
  // share it (a room app's file only), open it beside, or expand it. Expand is always the rightmost.
  import { onDestroy } from "svelte";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { AppTarget } from "../apps/model";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { appFocusRequest } from "../room-layout/focus";
  import AttachmentCard, { cardIconClass } from "./AttachmentCard.svelte";
  import ShareButton from "../apps/ShareButton.svelte";
  let {
    target,
    name,
    meta,
    fileId,
    actions,
    vb,
    ...rest
  }: {
    target: AppTarget;
    name: string;
    meta: string;
    /** The room app's file, for Compartilhar. None: no share button. */
    fileId?: string;
    actions: Pick<ChatActions, "openApp" | "appShare">;
    vb: Pick<ChatBridge, "t">;
    [key: `data-${string}`]: string | boolean | undefined;
  } = $props();
  let active = true;
  onDestroy(() => {
    active = false;
  });
  function open(event: MouseEvent, full: boolean) {
    if (
      !active ||
      !(event.currentTarget instanceof HTMLElement) ||
      !event.currentTarget.isConnected
    )
      return;
    appFocusRequest.set(full ? `${target.connection}/${target.tool}` : null);
    actions.openApp?.(target);
  }
</script>

<AttachmentCard
  {...rest}
  icon="grid-01"
  {name}
  {meta}
  disabled={!actions.openApp}
  openData={{ "data-room-app-open": true }}
  open={(event) => open(event, false)}
>
  {#snippet trailing()}{#if actions.appShare && fileId && target.connection === "room"}<ShareButton
        share={actions.appShare}
        {fileId}
        tool={target.tool}
        t={vb.t}
      />{/if}<IconButton
      label={vb.t("Abrir ao lado")}
      data-room-app-beside
      size="icon"
      disabled={!actions.openApp}
      class={cardIconClass}
      onclick={(event) => open(event, false)}
      ><Icon icon="layout-right" size={18} /></IconButton
    ><IconButton
      label={vb.t("Expandir")}
      data-room-app-expand
      size="icon"
      disabled={!actions.openApp}
      class={cardIconClass}
      onclick={(event) => open(event, true)}
      ><Icon icon="expand-01" size={18} /></IconButton
    >{/snippet}
</AttachmentCard>
