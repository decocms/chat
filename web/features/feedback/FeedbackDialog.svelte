<script lang="ts">
  // "Mandar feedback" in the guide menu, as the approved mock (Pamela, deco.chat b1e9be13fb69 thread b4b2017f,
  // msgs 10620 and 10716): kind, text, prints and videos, "Incluir versão e sistema"; then the same dialog shows Dex
  // edge to edge on top, as the mock (Pamela msg 10806), and "Ver no chat" opens your copy. Prints and videos: a
  // button while there are none, then a "+" tile after the thumbnails (Slack, Linear, Notion); paste and drop work too.
  import { untrack } from "svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/cn";
  import { feedbackCopy } from "./copy";
  import FeedbackForm from "./FeedbackForm.svelte";
  import FeedbackSent from "./FeedbackSent.svelte";
  import { createFeedbackReport } from "./report.svelte";

  let {
    open = $bindable(false),
    lang,
    onSeeInChat,
  }: {
    open?: boolean;
    lang: "pt" | "en";
    /** Opens your Inbox's chat, where the copy went. */
    onSeeInChat?: () => void;
  } = $props();

  const t = $derived(feedbackCopy(lang));
  const report = createFeedbackReport(() => t);
  $effect(() => {
    if (open) return untrack(report.start);
  });
  const sent = () => report.phase === "sent";
  const close = () => {
    open = false;
  };
  const seeInChat = () => {
    close();
    onSeeInChat?.();
  };
</script>

<Dialog bind:open>
  <DialogContent
    closeLabel={t.close}
    preventScroll={false}
    preventOverflowTextSelection={false}
    class={cn(studioType, sent() && "overflow-hidden pt-0")}
    closeButtonClassName={sent()
      ? "bg-background/90 text-foreground shadow-edge hover:bg-background"
      : undefined}
  >
    {#if sent()}
      <FeedbackSent
        onclose={close}
        onsee={onSeeInChat ? seeInChat : undefined}
        {t}
      />
    {:else}
      <DialogHeader>
        <DialogTitle>{t.title}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <FeedbackForm {report} oncancel={close} {t} />
    {/if}
  </DialogContent>
</Dialog>
