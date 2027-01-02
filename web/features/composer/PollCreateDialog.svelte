<script lang="ts">
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import type { PollForm } from "./poll/form";
  import PollFields from "./poll/PollFields.svelte";
  let {
    form,
    t,
    open = $bindable(false),
  }: {
    form: PollForm;
    t: ChatBridge["t"];
    open?: boolean;
  } = $props();
  const draft = untrack(() => form.state);
  const close = () => {
    open = false;
  };
  let previousNotice = "";
  function closeWhenCreated(notice: string) {
    if (notice === previousNotice) return;
    previousNotice = notice;
    if (notice === "poll-created") close();
  }
  $effect(() => {
    const { notice } = draft.current;
    untrack(() => closeWhenCreated(notice));
  });
</script>

<Dialog bind:open>
  <DialogContent
    class="font-sans text-sm text-foreground"
    closeLabel={t("Fechar")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
  >
    <DialogHeader>
      <DialogTitle class="font-sans">{t("Nova votação")}</DialogTitle>
    </DialogHeader>
    <PollFields {form} {t} {open} {close} />
  </DialogContent>
</Dialog>
