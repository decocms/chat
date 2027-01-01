<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import EmojiPicker from "../../composer/EmojiPicker.svelte";
  import { toolbarReactions } from "../reactions";
  import type { MessageActing } from "./controller.svelte";
  import QuickReaction from "./QuickReaction.svelte";
  /** Reactions sit with the actions, at the top (Valls): the three quick ones, then any other you gave, then 🙂 for
   *  every emoji. */
  let {
    acting,
    message,
    me,
    vb,
  }: {
    acting: MessageActing;
    message: ChatMessage;
    me: string;
    vb: ChatBridge;
  } = $props();
</script>

{#each toolbarReactions(message.reactions, me) as emoji (emoji)}<QuickReaction
    {emoji}
    mine={acting.mine(emoji)}
    onreact={acting.react}
    {vb}
  />{/each}
<EmojiPicker
  t={vb.t}
  bind:open={() => acting.picking, acting.setPicking}
  account={me}
  onpick={acting.react}
  side="top"
  align="end"
  data-reactions-picker={String(message.id)}
>
  {#snippet trigger(props)}<IconButton
      {...props}
      label={vb.t("Mais reações")}
      data-more-reactions={message.id}
      class="rounded-full text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
      ><Icon icon="face-smile" size={16} /></IconButton
    >{/snippet}
</EmojiPicker>
<div aria-hidden="true" class="mx-0.5 h-4 w-px shrink-0 bg-border"></div>
