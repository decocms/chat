<script lang="ts">
  import type { Attachment } from "../../../../shared/room";
  import VoiceMessage from "../../voice/VoiceMessage.svelte";
  import MessageEditor from "../MessageEditor.svelte";
  import { mentionAuthor } from "../model";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  /** A message recorded in the composer: its player, with the text as the transcript. */
  let {
    file,
    voice,
    editing,
    message,
    room,
    actions,
    vb,
  }: MessageScene & {
    file: Attachment;
    voice: NonNullable<Attachment["voice"]>;
    editing: boolean;
  } = $props();
  const transcribed = () => (editing ? false : !!message.text);
</script>

{#snippet transcript()}<Rich
    text={message.text}
    mode="human"
    author={mentionAuthor(message, vb)}
    {room}
    {actions}
    {vb}
  />{/snippet}
<VoiceMessage
  {file}
  {voice}
  roomId={room.id}
  who={vb.name(message.author)}
  mine={message.author === room.me}
  clientId={message.outgoing?.clientId}
  transcribing={message.outgoing?.transcribing}
  text={message.text}
  transcript={transcribed() ? transcript : undefined}
  {editing}
  {vb}
/>
{#if editing}<MessageEditor {message} {actions} {vb} {room} />{/if}
