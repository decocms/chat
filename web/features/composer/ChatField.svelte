<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import VoiceBar from "../voice/VoiceBar.svelte";
  import EmojiPicker from "./EmojiPicker.svelte";
  import { FieldParts } from "./field/field.svelte";
  import FieldActions from "./field/FieldActions.svelte";
  import FieldIcon from "./field/FieldIcon.svelte";
  import FieldMirror from "./field/FieldMirror.svelte";
  import FormatHints from "./field/FormatHints.svelte";
  import { emojiButton, FIELD_BOX, rowClass, textClass } from "./field/look";
  import MoreMenu from "./field/MoreMenu.svelte";
  import { textRows } from "./field/parts";
  import type { ChatFieldProps } from "./field/types";

  /** The chat box: emoji, + menu, the field, voice messages, dictation and send (field/field.svelte.ts). */
  const props: ChatFieldProps = $props();
  const field = new FieldParts(props);
  const { dictation, menus, recording, text } = field;
  const box = $derived(props.state);
  const selects = () => field.focused && box.caret !== box.selectionEnd;
  const readCaret = () => text.readCaret();

  /** Stops dictation without sending. A voice message stops and stays: pausing loses nothing. */
  export const cancel = () => field.cancel();
  /** The phone's composer goes to rest. */
  export const rest = () => field.rest();
  /** Puts `text` at the caret (or over the selection) and focuses the field. */
  export const insert = (words: string) => text.insert(words);
  /** Focuses the field, optionally moving the caret. */
  export const focus = (at?: number, permit?: () => boolean) =>
    text.focus(at, permit);
</script>

<!-- One filled field (#3692): the + on the left, emoji and the mic on the right, the reply and the
     attachments inside it, on top. On phones the mic and send share one cell, so the text never moves
     sideways: send takes the mic's place when there is something to send (#3821). On a computer both
     show; send is off until there is something to send. The mic records a voice message (VoiceBar, over the row);
     dictation is in the + menu. -->
<form
  bind:this={field.gate.root}
  data-chat-box
  data-composer-field
  data-ready={props.ready ? "true" : "false"}
  data-swap={field.swap ? "true" : "false"}
  class={FIELD_BOX}
  onsubmit={field.form}
>
  {@render props.above()}
  <div class={rowClass(props, recording.on)}>
    {#if box.dictating}<IconButton
        label={props.t("Descartar ditado")}
        size="icon"
        class="text-destructive-text hover:bg-secondary-hover hover:text-destructive-text"
        data-composer-discard
        onpointerdown={field.keepFocus}
        onclick={dictation.discard}
        ><Icon icon="trash-01" size={16} /></IconButton
      >{/if}
    <div class={["relative", box.dictating && "hidden"]}>
      <MoreMenu
        {field}
        pill={props.settles}
        menu={props.menu}
        textarea={box.textarea}
        t={props.t}
      />
    </div>
    <label for={props.id} class="sr-only">{props.label}</label>
    <!-- While you dictate, the box is a recording bar: a red dot and the time, the text as it comes, a trash on the left
         that puts the text back as it was before the dictation. -->
    {#if box.dictating}<span
        data-composer-recording
        class="flex h-9 shrink-0 items-center gap-1.5 pl-1.5 text-sm text-muted-foreground tabular-nums"
        ><span class="size-2 animate-pulse rounded-full bg-destructive"
        ></span>{dictation.time}</span
      >{/if}
    <div class="relative flex min-w-0 flex-1">
      {#if selects() && !field.off}<FormatHints t={props.t} />{/if}
      <FieldMirror
        bind:ref={text.mirror}
        parts={text.parts}
        styled={text.styled}
      />
      <Textarea
        bind:ref={box.textarea}
        data-rum-composer
        id={props.id}
        rows={textRows(props.value)}
        placeholder={props.placeholder}
        value={text.view.text}
        {...props.inputProps}
        disabled={field.off}
        class={textClass(text.styled)}
        onscroll={text.scroll}
        oninput={field.input}
        oncopy={text.copy}
        oncut={text.cut}
        onselect={readCaret}
        onclick={readCaret}
        onkeyup={field.keyup}
        onkeydown={field.keydown}
        onpaste={field.paste}
        onfocus={field.focus}
        onblur={field.blur}
      />
    </div>
    <EmojiPicker
      t={props.t}
      bind:open={menus.emoji}
      account={props.account}
      onpick={text.insert}
      keepFocusOnPick
      side="top"
      align="end"
      onbeforeopen={menus.beforeEmoji}
    >
      {#snippet trigger(trigger)}<IconButton
          {...trigger}
          label={props.t("Emoji")}
          size="icon"
          data-composer-emoji
          class={emojiButton(box.dictating, props.settles)}
          disabled={field.off}
          ><FieldIcon icon="face-smile" pill={props.settles} /></IconButton
        >{/snippet}
    </EmojiPicker>
    <FieldActions
      {field}
      pill={props.settles}
      state={box}
      sendDisabled={props.sendDisabled}
      t={props.t}
    />
    {#if recording.recorder && recording.on}<VoiceBar
        recorder={recording.recorder}
        view={recording.view}
        drag={recording.drag}
        sending={recording.sending}
        onsend={recording.send}
        ondiscard={recording.discard}
        t={props.t}
        locale={props.locale}
      />{/if}
  </div>
  {#if recording.recorder}<span role="status" data-voice-status class="sr-only"
      >{recording.said}</span
    >{/if}
</form>
