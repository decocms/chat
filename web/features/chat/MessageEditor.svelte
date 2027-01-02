<script lang="ts">
  import {
    createMessageEditor,
    type EditorProps,
  } from "./editor/editor.svelte";
  import { backCloses } from "../phone-bar/backCloses.svelte";
  import EditorBox from "./editor/EditorBox.svelte";
  import EditorEmoji from "./editor/EditorEmoji.svelte";
  import EditorHint from "./editor/EditorHint.svelte";
  import EditorMentions from "./editor/EditorMentions.svelte";
  /**
   * Your message, edited in place like Discord: the text becomes a box as wide as the text was, Enter saves
   * (Shift+Enter is a new line), Esc cancels.
   */
  const props: EditorProps = $props();
  const uid = $props.id();
  const editor = createMessageEditor(() => props);
  backCloses(() => true, editor.cancel);
</script>

<div data-message-editor={props.message.id} class="relative space-y-1 pt-0.5">
  {#if editor.mentions.items.length}<EditorMentions
      {uid}
      mentions={editor.mentions}
      vb={props.vb}
      room={props.room.id}
    />{/if}
  <div
    class="flex items-end gap-1 rounded-xl bg-muted py-1 pr-1 pl-3 transition-shadow duration-150 ease-[var(--vb-ease-out-cubic)] focus-within:shadow-[inset_0_0_0_1px_var(--vb-input)]"
  >
    <EditorBox {uid} {editor} t={props.vb.t} />
    <EditorEmoji t={props.vb.t} onpick={editor.emoji} />
  </div>
  {#if editor.error}<p role="alert" class="m-0 text-xs text-destructive-text">
      {editor.error}
    </p>{/if}
  <EditorHint
    t={props.vb.t}
    busy={editor.busy}
    oncancel={editor.cancel}
    onsave={editor.save}
  />
</div>
