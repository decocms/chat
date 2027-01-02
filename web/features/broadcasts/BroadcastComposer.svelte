<script lang="ts">
  // "Novo comunicado" (shared/broadcast.ts): one message to a group, where each person gets their own thread in the DM
  // with you and marks it done. Two steps in one dialog: Para (BroadcastAudience) and Mensagem (BroadcastWrite).
  // The caps (200 people, 10 a day) are on screen, and the server's refusals show as it words them.
  import { untrack } from "svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import type { MeResult } from "../../../shared/schemas";
  import type { BroadcastApi } from "./api";
  import BroadcastAudience from "./BroadcastAudience.svelte";
  import BroadcastWrite from "./BroadcastWrite.svelte";
  import { broadcastComposerRoom } from "./composer";
  import { createBroadcastDraft } from "./draft.svelte";
  import type { Copy } from "./model";
  import { createBroadcastPreview } from "./preview.svelte";
  import { createBroadcastSearch } from "./search.svelte";
  import { createBroadcastSending } from "./sending.svelte";
  import { composerLine } from "./words";

  let {
    open = $bindable(false),
    me,
    lang,
    t,
    api,
    onsent,
  }: {
    open?: boolean;
    me: MeResult;
    lang: "pt" | "en";
    t: Copy;
    api: BroadcastApi;
    /** Sent: the broadcast's id (the page opens its thread in your smart Inbox). */
    onsent: (id: string) => void;
  } = $props();

  let field = $state.raw<HTMLInputElement | null>(null);
  // "Comunicado para a sala" (a room's menu): that room's chip joins the draft, once. It runs before the effects of
  // the parts below: the search tells the server where the screen was opened from.
  $effect(() => {
    const room = broadcastComposerRoom.current;
    if (!open || !room) return;
    broadcastComposerRoom.set(null);
    search.openedFromRoom();
    untrack(() => {
      if (!sending.locked) draft.startInRoom(room);
    });
  });
  const screen = {
    get open() {
      return open;
    },
    get me() {
      return me;
    },
    get api() {
      return api;
    },
    t: (pt: string, vars?: Record<string, string | number>) => t(pt, vars),
    sent(id: string) {
      open = false;
      onsent(id);
    },
  };
  const draft = createBroadcastDraft();
  const search = createBroadcastSearch(screen, draft);
  const preview = createBroadcastPreview(screen, draft);
  const sending = createBroadcastSending(screen, draft, preview);
  const close = () => {
    open = false;
  };
</script>

<TitledDialog
  bind:open
  title={t("Novo comunicado")}
  description={composerLine(draft.step, preview.count, t)}
  closeLabel={t("Fechar")}
  initialFocus={() => field}
  class="gap-3 md:max-w-xl"
>
  <div data-broadcast-composer={draft.step} class="flex min-h-0 flex-col gap-3">
    {#if draft.step === "audience"}
      <BroadcastAudience
        {draft}
        {search}
        {preview}
        locked={sending.locked}
        onclose={close}
        bind:field
        {t}
      />
    {:else}
      <BroadcastWrite {draft} {sending} count={preview.count} {lang} {t} />
    {/if}
  </div>
</TitledDialog>
