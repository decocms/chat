<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { QUICK_REACTIONS } from "../reactions";
  import type { MessageActing } from "./controller.svelte";
  import SheetReaction from "./SheetReaction.svelte";
  let {
    acting,
    messageId,
    vb,
  }: { acting: MessageActing; messageId: number; vb: ChatBridge } = $props();
  const QUICK = QUICK_REACTIONS.slice(0, 6);
  const pick = () => acting.fromSheet(() => acting.setPicking(true));
  const react = (emoji: string) => acting.fromSheet(() => acting.react(emoji));
</script>

<div data-sheet-reactions class="mb-2 flex items-center justify-between gap-1">
  {#each QUICK as emoji (emoji)}<SheetReaction
      {emoji}
      mine={acting.mine(emoji)}
      onreact={react}
      {vb}
    />{/each}<IconButton
    label={vb.t("Mais reações")}
    data-more-reactions={messageId}
    class="size-11 rounded-full bg-muted text-muted-foreground"
    onclick={pick}><Icon icon="face-smile" size={20} /></IconButton
  >
</div>
