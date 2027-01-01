<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import EmojiPicker from "../../composer/EmojiPicker.svelte";
  /** Every other emoji, in a popover next to this button (like Discord's and Slack's "add reaction"). Only on hover,
   *  also when the message has chips (Gimenes #5477); phones react from the long press. */
  let {
    messageId,
    me,
    vb,
    open,
    setOpen,
    onreact,
  }: {
    messageId: number;
    me: string;
    vb: ChatBridge;
    open: boolean;
    setOpen: (open: boolean) => void;
    onreact: (emoji: string) => void;
  } = $props();
  /** Shown while the mouse is on the message (or focus is in it), or while the emoji popover is open. */
  const HOVER_ONLY =
    "invisible opacity-0 transition-[opacity,visibility] duration-150 pointer-fine:group-hover:visible pointer-fine:group-hover:opacity-100 pointer-fine:group-has-focus-visible:visible pointer-fine:group-has-focus-visible:opacity-100 in-data-[picking]:visible in-data-[picking]:opacity-100 motion-reduce:transition-none";
</script>

<EmojiPicker
  t={vb.t}
  bind:open={() => open, setOpen}
  account={me}
  onpick={onreact}
  side="top"
  align="start"
  data-emoji-popover={String(messageId)}
>
  {#snippet trigger(props)}<button
      {...props}
      type="button"
      aria-label={vb.t("Reagir a esta mensagem")}
      title={vb.t("Reagir a esta mensagem")}
      data-add-reaction
      class="{HOVER_ONLY} inline-flex h-6 pointer-coarse:hidden cursor-pointer items-center justify-center rounded-full border border-solid border-transparent bg-muted px-2 text-muted-foreground transition-colors hover:border-border hover:text-foreground data-[state=open]:border-border data-[state=open]:text-foreground"
      ><Icon icon="face-smile" size={16} /></button
    >{/snippet}
</EmojiPicker>
