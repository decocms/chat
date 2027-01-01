<script lang="ts">
  import Dialog from "../../../lib/studio/Dialog.svelte";
  import DialogContent from "../../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageVersion } from "../../../../shared/room";
  import HistoryVersion from "./HistoryVersion.svelte";
  let {
    history,
    open,
    setOpen,
    vb,
  }: {
    /** Null until the room answers. */
    history: readonly MessageVersion[] | null;
    open: boolean;
    setOpen: (open: boolean) => void;
    vb: ChatBridge;
  } = $props();
</script>

<Dialog bind:open={() => open, setOpen}>
  <DialogContent
    class="font-sans text-sm text-foreground"
    closeLabel={vb.t("Fechar")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
  >
    <DialogHeader>
      <DialogTitle class="pr-8 font-sans"
        >{vb.t("Histórico da mensagem")}</DialogTitle
      >
    </DialogHeader>
    {#if history === null}<p role="status" class="m-0 text-muted-foreground">
        {vb.t("Carregando…")}
      </p>{:else}<ol class="m-0 flex list-none flex-col gap-3 p-0">
        {#each history as version (version.ts)}<HistoryVersion
            {version}
            {vb}
          />{/each}
      </ol>{/if}
  </DialogContent>
</Dialog>
