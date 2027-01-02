<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { Follow } from "./follow.svelte";
  import VoiceText from "./VoiceText.svelte";

  /** Under the player: the message's text, "Transcrevendo…" while it comes, or that there is none. */
  let {
    waiting = false,
    whole = $bindable(false),
    long = $bindable(false),
    follow,
    children,
    t,
  }: {
    waiting?: boolean;
    /** The text is open, and it has more than two lines (VoiceText). */
    whole?: boolean;
    long?: boolean;
    children?: Snippet;
    /** With a text: what it follows. */
    follow?: Follow;
    t: ChatBridge["t"];
  } = $props();
</script>

<div
  data-voice-transcript
  class="mt-2.5 border-t border-foreground/10 pt-2.5 pl-1 text-sm text-foreground/80 max-md:text-[15px] max-md:leading-[21px]"
>
  {#if children && follow}<VoiceText
      bind:whole
      bind:long
      {follow}
      {children}
      {t}
    />
  {:else if waiting}<span role="status" class="flex items-center gap-1.5"
      ><Spinner size="2xs" />{t("Transcrevendo…")}</span
    >
  {:else}{t("Sem transcrição.")}{/if}
</div>
