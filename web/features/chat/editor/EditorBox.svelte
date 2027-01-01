<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { markdownPaste } from "../../composer/markdownShortcuts";
  import type { MessageEditing } from "./editor.svelte";
  /** The text being edited: a box as wide as the text was. */
  let {
    uid,
    editor,
    t,
  }: { uid: string; editor: MessageEditing; t: ChatBridge["t"] } = $props();
  const mentions = $derived(editor.mentions);
</script>

<textarea
  {@attach editor.attach}
  bind:value={editor.text}
  rows={1}
  aria-label={t("Texto da mensagem")}
  aria-busy={editor.busy || undefined}
  aria-autocomplete="list"
  aria-controls={mentions.items.length ? `${uid}-mentions` : undefined}
  aria-activedescendant={mentions.items.length
    ? `${uid}-mention-${mentions.selected}`
    : undefined}
  readonly={editor.busy}
  class="my-1 block max-h-64 min-h-6 min-w-0 flex-1 resize-none border-0 bg-transparent p-0 font-sans text-[0.875rem] leading-6 break-words text-foreground outline-none [field-sizing:content] pointer-coarse:text-[16px] focus-visible:outline-none"
  onkeydown={editor.keydown}
  oninput={mentions.typed}
  onkeyup={mentions.track}
  onclick={mentions.track}
  onfocus={mentions.focus}
  onblur={mentions.blur}
  onpaste={markdownPaste}></textarea>
