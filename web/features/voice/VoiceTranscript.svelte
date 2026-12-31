<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import VoiceText from "./VoiceText.svelte";

  /** Under the player: the message's text, "Transcrevendo…" while it comes, or that there is none. */
  let {
    waiting = false,
    children,
    t,
  }: { waiting?: boolean; children?: Snippet; t: ChatBridge["t"] } = $props();
</script>

<div
  data-voice-transcript
  class="mt-2.5 border-t border-foreground/10 pt-2.5 pl-1 text-sm text-foreground/80 max-md:text-[15px] max-md:leading-[21px]"
>
  {#if children}<VoiceText {children} {t} />
  {:else if waiting}<span role="status" class="flex items-center gap-1.5"
      ><Spinner size="2xs" />{t("Transcrevendo…")}</span
    >
  {:else}{t("Sem transcrição.")}{/if}
</div>
