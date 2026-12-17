<script lang="ts">
  // Under the smart Inbox's composer, with no agent of yours on there (approved mock fluxo-1): one quiet line. chat's
  // summary of the day needs no agent (Book.inboxBrief); an agent adds drafts and help with what is stuck. Its link opens
  // "Seus agents", whose "Ligar" is one click. Hidden until the agents' list answered, so it does not flash.
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { homeText } from "../home/copy";
  import { reviewLinked } from "./agents";
  let {
    owner,
    lang = "pt",
    onopen,
  }: {
    owner: RoomAgentSession;
    lang?: "pt" | "en";
    onopen: () => void;
  } = $props();
  const agents = $derived(owner.state);
  const data = $derived($agents.data);
</script>

{#if data && !reviewLinked(data)}<p
    data-smart-review-hint
    class="m-0 flex items-center gap-1.5 px-4 pb-2 text-xs text-muted-foreground md:px-0"
  >
    <Icon icon="zap" size={12} class="shrink-0" /><button
      type="button"
      data-smart-review-hint-open
      class="cursor-pointer text-foreground underline underline-offset-2 hover:text-foreground/80 focus-visible:outline-2 focus-visible:outline-ring"
      onclick={() => onopen()}>{homeText(lang, "smartReviewHintButton")}</button
    ><span class="min-w-0 truncate">: {homeText(lang, "smartReviewHint")}</span>
  </p>{/if}
