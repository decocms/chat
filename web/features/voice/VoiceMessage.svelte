<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment, Voice } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import { hearVoice, heardVoices } from "./heard";
  import { browserVoices } from "./store";
  import VoicePlayer from "./VoicePlayer.svelte";
  import VoiceTranscript from "./VoiceTranscript.svelte";
  import { messageWave } from "./wave";
  import { voiceMessageText } from "./words";

  type VoiceMessageProps = {
    file: Attachment;
    voice: Voice;
    roomId: string;
    /** Who said it. */
    who: string;
    mine: boolean;
    /** Yours, and not in the room yet: the sound is on this device (store.ts). */
    clientId?: string;
    transcribing?: boolean;
    /** Its text is in the editor, under this. */
    editing?: boolean;
    vb: ChatBridge;
    /** What was said, and how the chat draws it, if there is a text. */
    text: string;
    transcript?: Snippet;
  };
  /** A voice message in the chat: one card with the player and, under it, the transcript (the message's text), two
   *  lines until you open it. */
  const props: VoiceMessageProps = $props();
  // Here, not with the text: an open transcript is still open after its text was edited.
  let whole = $state.raw(false),
    long = $state.raw(false);
  const wave = $derived(messageWave(props.voice));
  const address = () =>
    `/api/books/${encodeURIComponent(props.roomId)}/files/${encodeURIComponent(props.file.id)}`;
  const sound = () =>
    props.clientId ? browserVoices().now(props.clientId) : address();
  const heard = () => {
    if (!props.mine) hearVoice(props.file.id);
  };
</script>

<div
  data-voice-message
  role="group"
  aria-label={voiceMessageText(props.who, props.voice.ms, props.vb.t)}
  class="mt-1.5 w-full max-w-[400px] rounded-2xl bg-secondary-hover p-2.5 pr-3.5"
>
  <VoicePlayer
    source={sound}
    ms={props.voice.ms}
    {wave}
    look="bubble"
    label={props.vb.t("Ouvir")}
    t={props.vb.t}
    locale={props.vb.locale}
    unheard={!props.mine && !heardVoices.current.has(props.file.id)}
    onplay={heard}
    text={props.text ||
      props.vb.t(props.transcribing ? "Transcrevendo…" : "Sem transcrição.")}
    words={props.voice.words}
  >
    {#snippet under(playback)}{#if props.transcript}<VoiceTranscript
          bind:whole
          bind:long
          follow={{ playback, text: props.text, words: props.voice.words }}
          t={props.vb.t}>{@render props.transcript()}</VoiceTranscript
        >{:else if props.transcribing}<VoiceTranscript waiting t={props.vb.t} />
      {:else if !props.clientId && !props.editing}<VoiceTranscript
          t={props.vb.t}
        />{/if}{/snippet}
  </VoicePlayer>
</div>
