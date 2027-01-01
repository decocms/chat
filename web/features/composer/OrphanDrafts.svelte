<script lang="ts">
  import { untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { ComposerDrafts, OrphanDraft } from "./drafts";
  import { OrphanReview } from "./orphanReview.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  let {
    room,
    drafts,
    vb,
  }: { room: Room; drafts: ComposerDrafts; vb: ChatBridge } = $props();
  const changes = untrack(() => drafts.changes);
  const orphans = $derived.by(() => {
    $changes;
    return drafts.orphans(room);
  });
  const review = new OrphanReview(() => orphans, {
    get room() {
      return room;
    },
    get drafts() {
      return drafts;
    },
    get vb() {
      return vb;
    },
  });
  const start = (draft: OrphanDraft) => () => review.start(draft);
</script>

{#if orphans.length}
  <aside
    data-composer-orphans
    class="flex flex-wrap items-center gap-2 border-t border-border p-2 text-sm text-muted-foreground"
  >
    <span>{vb.t("Rascunhos de conversas removidas")}: {orphans.length}</span>
    {#each orphans as item (item.scope.thread)}
      <Button variant="outline" size="sm" onclick={start(item)}
        >{vb.t("Revisar rascunho")}: {item.scope.thread}</Button
      >
    {/each}
  </aside>
{/if}
<Dialog bind:open={review.open}>
  <DialogContent
    class="font-sans text-sm text-foreground"
    closeLabel={vb.t("Fechar")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
  >
    <DialogHeader>
      <DialogTitle class="pr-8 font-sans"
        >{vb.t("Revisar rascunho")}</DialogTitle
      >
      <DialogDescription
        >{vb.t(
          "A conversa não existe mais. Copie ou descarte o rascunho.",
        )}</DialogDescription
      >
    </DialogHeader>
    <Textarea
      readonly
      value={review.text}
      aria-label={vb.t("Rascunho original")}
      rows={8}
    />
    {#if review.notice}<p
        role="status"
        class="m-0 text-sm text-muted-foreground"
      >
        {review.notice}
      </p>{/if}
    <div class="flex justify-end gap-2">
      <Button variant="outline" disabled={!review.current} onclick={review.copy}
        >{vb.t("Copiar")}</Button
      >
      <Button
        variant="destructive"
        disabled={!review.current}
        onclick={review.discard}>{vb.t("Descartar rascunho")}</Button
      >
    </div>
  </DialogContent>
</Dialog>
