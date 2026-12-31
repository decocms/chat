<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { failureText } from "../snackbar/model";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import EmojiPicker from "../composer/EmojiPicker.svelte";
  import {
    markdownPaste,
    markdownShortcut,
  } from "../composer/markdownShortcuts";
  import { stopEditing } from "./editing";
  import { flatText } from "../../../shared/inline/flatten";
  import type { Room } from "../../../shared/room";
  import { mentionPicks } from "../composer/model";
  import MentionOptions from "../composer/MentionOptions.svelte";
  import { logger } from "../../lib/logger";
  let {
    message,
    actions,
    vb,
    room,
  }: {
    message: ChatMessage;
    actions: ChatActions;
    vb: ChatBridge;
    room: Room;
  } = $props();
  const uid = $props.id();
  // Your message, edited in place like Discord: the text becomes a box as wide as the text was, Enter saves (Shift+Enter
  // is a new line), Esc cancels. The same "msg.edit" the edit dialog sent.
  // Its mention links read as the current @names (mentions-as-links plan, PR 2): you edit what you see, and the server
  // links the @names again on save, so they are chips again.
  const shown = untrack(() =>
    flatText(
      message.text ?? "",
      (kind, id) => (kind === "agent" ? vb.agentsById?.[id]?.full : undefined),
      undefined,
      // A time token stays as written, so the save keeps its instant.
      null,
    ),
  );
  let text = $state(shown),
    busy = $state(false),
    error = $state(""),
    picking = $state(false),
    box = $state<HTMLTextAreaElement | null>(null),
    editor = $state<HTMLElement | null>(null),
    caret = $state(shown.length),
    pickAt = $state(0),
    mentionClosed = $state(true);
  let active = true,
    blurTimer: ReturnType<typeof setTimeout> | undefined;
  // The composer's @ list (mentionPicks): the room's people and agents. A pick inserts the plain @handle, the same
  // text the rest of the box shows; the server links it on save, as it links a new message. No "Convidar" rows: an
  // edit brings no one into the room.
  const mentions = $derived(
    mentionClosed
      ? null
      : mentionPicks(
          text,
          caret,
          room,
          vb.knownNames,
          vb.mentionAgents ?? [],
          [],
        ),
  );
  const items = $derived(mentions?.items ?? []);
  const selected = $derived(items.length ? pickAt % items.length : 0);
  function track() {
    if (box && box.selectionStart === box.selectionEnd)
      caret = box.selectionStart;
  }
  async function choose(index: number) {
    const pick = mentions?.items[index];
    if (!active || !box || !mentions || !pick) return;
    const start = mentions.start,
      inserted = `@${pick.handle} `;
    text = text.slice(0, start) + inserted + text.slice(caret);
    caret = start + inserted.length;
    mentionClosed = true;
    await tick();
    if (!active || !box) return;
    box.focus();
    box.setSelectionRange(caret, caret);
  }
  onMount(() => {
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    // The whole editor in view, its "esc / enter" line too (ArrowUp from the composer opens it at the list's foot).
    editor?.scrollIntoView({ block: "nearest" });
  });
  onDestroy(() => {
    active = false;
    clearTimeout(blurTimer);
  });
  function cancel() {
    stopEditing(message.id);
  }
  async function save() {
    if (busy) return;
    // An empty text does not delete the message: that is the delete button, which asks first.
    if (!text.trim()) return;
    if (text === shown) {
      cancel();
      return;
    }
    busy = true;
    error = "";
    const outcome = await actions.request({
      t: "msg.edit",
      id: message.id,
      text,
    });
    if (!active) return;
    busy = false;
    // The room's reason in the person's words (snackbar/refusals.ts: "Você só pode editar…"), never its own text.
    if (!outcome.ok) {
      logger.warn("msg.edit refused", outcome.error);
      error = vb.t(failureText(outcome, "Não deu para editar a mensagem."));
    } else cancel();
  }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (items.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        pickAt =
          (selected + (event.key === "ArrowDown" ? 1 : items.length - 1)) %
          items.length;
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        void choose(selected);
        return;
      }
      if (event.key === "Escape") {
        // Closes the list only; a second Esc cancels the edit.
        event.preventDefault();
        event.stopPropagation();
        mentionClosed = true;
        return;
      }
    }
    if (markdownShortcut(event)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void save();
    }
  }
  async function insert(emoji: string) {
    if (!active || !box) return;
    const start = box.selectionStart,
      end = box.selectionEnd;
    text = text.slice(0, start) + emoji + text.slice(end);
    await tick();
    if (!active || !box) return;
    box.focus();
    box.setSelectionRange(start + emoji.length, start + emoji.length);
  }
</script>

<div
  bind:this={editor}
  data-message-editor={message.id}
  class="relative space-y-1 pt-0.5"
>
  {#if items.length}<div
      id={`${uid}-mentions`}
      role="listbox"
      aria-label={vb.t("Mencionar")}
      data-message-editor-mentions
      class="absolute bottom-full left-0 z-20 mb-1 max-h-64 max-w-full overflow-auto rounded-xl bg-popover p-1 text-sm text-popover-foreground shadow-edge-raised"
    >
      <MentionOptions
        {items}
        {selected}
        idPrefix={`${uid}-mention`}
        {vb}
        room={room.id}
        onchoose={(index) => void choose(index)}
      />
    </div>{/if}
  <div
    class="flex items-end gap-1 rounded-xl bg-muted py-1 pr-1 pl-3 transition-shadow duration-150 ease-[var(--vb-ease-out-cubic)] focus-within:shadow-[inset_0_0_0_1px_var(--vb-input)]"
  >
    <textarea
      bind:this={box}
      bind:value={text}
      rows={1}
      aria-label={vb.t("Texto da mensagem")}
      aria-busy={busy || undefined}
      aria-autocomplete="list"
      aria-controls={items.length ? `${uid}-mentions` : undefined}
      aria-activedescendant={items.length
        ? `${uid}-mention-${selected}`
        : undefined}
      readonly={busy}
      class="my-1 block max-h-64 min-h-6 min-w-0 flex-1 resize-none border-0 bg-transparent p-0 font-sans text-[0.875rem] leading-6 break-words text-foreground outline-none [field-sizing:content] pointer-coarse:text-[16px] focus-visible:outline-none"
      onkeydown={keydown}
      oninput={() => {
        track();
        pickAt = 0;
        mentionClosed = false;
      }}
      onkeyup={track}
      onclick={track}
      onfocus={() => clearTimeout(blurTimer)}
      onblur={() => {
        blurTimer = setTimeout(() => {
          if (active) mentionClosed = true;
        }, 100);
      }}
      onpaste={markdownPaste}></textarea>
    <EmojiPicker
      t={vb.t}
      bind:open={picking}
      onpick={(emoji) => void insert(emoji)}
      keepFocusOnPick
    >
      {#snippet trigger(props)}<IconButton
          {...props}
          label={vb.t("Emoji")}
          data-message-editor-emoji
          class="shrink-0 text-muted-foreground hover:bg-secondary-hover hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          ><Icon icon="face-smile" size={16} /></IconButton
        >{/snippet}
    </EmojiPicker>
  </div>
  {#if error}<p role="alert" class="m-0 text-xs text-destructive-text">
      {error}
    </p>{/if}
  <p
    data-message-editor-hint
    class="m-0 text-xs text-muted-foreground select-none"
  >
    {vb.t("esc para")}
    <button
      type="button"
      data-message-editor-cancel
      class="cursor-pointer border-0 bg-transparent p-0 font-sans text-xs text-link hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      onclick={cancel}>{vb.t("cancelar")}</button
    >
    •
    {vb.t("enter para")}
    <button
      type="button"
      data-message-editor-save
      disabled={busy}
      class="cursor-pointer border-0 bg-transparent p-0 font-sans text-xs text-link hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
      onclick={() => void save()}>{vb.t("salvar")}</button
    >
  </p>
</div>
