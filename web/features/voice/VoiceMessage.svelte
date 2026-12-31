<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment, Voice } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import { hearVoice, heardVoices } from "./heard";
  import { browserVoices } from "./store";
  import VoicePlayer from "./VoicePlayer.svelte";
  import { voiceClock } from "./wave";
  /** A voice message in the chat: one card with the player and, under it, the transcript (the message's text), two
   *  lines until you open it. */
  let {
    file,
    voice,
    roomId,
    who,
    mine,
    clientId,
    transcribing = false,
    editing = false,
    vb,
    transcript,
  }: {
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
    /** The text, if there is one. */
    transcript?: Snippet;
  } = $props();
  const uid = $props.id();
  let whole = $state(false),
    long = $state(false),
    text = $state<HTMLElement | null>(null);
  $effect(() => {
    const node = text?.firstElementChild;
    if (!node || whole) return;
    const measure = () => (long = node.scrollHeight > node.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });
  const pending = $derived(!transcript && transcribing),
    missing = $derived(!transcript && !transcribing && !clientId && !editing);
  const wave = $derived(voice.wave.map((level) => level / 100));
</script>

<div
  data-voice-message
  role="group"
  aria-label={vb.t("Mensagem de voz de {who}, {time}", {
    who,
    time: voiceClock(voice.ms),
  })}
  class="mt-1.5 w-full max-w-[400px] rounded-2xl bg-secondary-hover p-2.5 pr-3.5"
>
  <VoicePlayer
    source={() =>
      clientId
        ? browserVoices().now(clientId)
        : `/api/books/${encodeURIComponent(roomId)}/files/${encodeURIComponent(file.id)}`}
    ms={voice.ms}
    {wave}
    look="bubble"
    label={vb.t("Ouvir")}
    t={vb.t}
    locale={vb.locale}
    unheard={!mine && !$heardVoices.has(file.id)}
    onplay={() => {
      if (!mine) hearVoice(file.id);
    }}
  />
  {#if transcript || pending || missing}<div
      data-voice-transcript
      class="mt-2.5 border-t border-foreground/10 pt-2.5 pl-1 text-sm text-foreground/80 max-md:text-[15px] max-md:leading-[21px]"
    >
      {#if transcript}<span class="sr-only">{vb.t("Transcrição")}: </span>
        <div
          bind:this={text}
          id={`${uid}-text`}
          class={cn(
            // The rich text has its own color, line height and scroll: the two lines are cut on its box.
            "*:data-rich-content:leading-5 *:data-rich-content:text-foreground/80 max-md:*:data-rich-content:leading-[21px]",
            !whole && "*:data-rich-content:line-clamp-2",
          )}
        >
          {@render transcript()}
        </div>
        {#if long || whole}<Button
            variant="link"
            size="sm"
            data-voice-more
            aria-expanded={whole}
            aria-controls={`${uid}-text`}
            class="h-6 px-0 text-[13px] text-foreground after:absolute after:-inset-y-2 after:-right-4 after:left-0 after:content-['']"
            onclick={() => (whole = !whole)}
            >{whole ? vb.t("Ver menos") : vb.t("Ver tudo")}</Button
          >{/if}
      {:else if pending}<span role="status" class="flex items-center gap-1.5"
          ><Spinner size="2xs" />{vb.t("Transcrevendo…")}</span
        >
      {:else}{vb.t("Sem transcrição.")}{/if}
    </div>{/if}
</div>
