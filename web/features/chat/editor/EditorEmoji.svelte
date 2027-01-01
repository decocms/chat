<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import EmojiPicker from "../../composer/EmojiPicker.svelte";
  /** The 🙂 of the box. */
  let { t, onpick }: { t: ChatBridge["t"]; onpick: (emoji: string) => void } =
    $props();
</script>

<EmojiPicker {t} {onpick} keepFocusOnPick>
  {#snippet trigger(props)}<IconButton
      {...props}
      label={t("Emoji")}
      data-message-editor-emoji
      class="shrink-0 text-muted-foreground hover:bg-secondary-hover hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
      ><Icon icon="face-smile" size={16} /></IconButton
    >{/snippet}
</EmojiPicker>
