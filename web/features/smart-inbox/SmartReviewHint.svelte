<script lang="ts">
  // The daily review needs an agent of yours on in the smart Inbox (src/smartInbox.ts reviewDue): with none, one line
  // says so, and its button opens "Seus agents". Hidden until the agents' list answered, so it does not flash.
  import Button from "../../lib/studio/Button.svelte";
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
    class="m-0 flex items-center gap-2 rounded-surface border border-border bg-card px-3 py-2 text-sm text-foreground"
  >
    <Icon
      icon="cpu-chip-01"
      size={16}
      class="shrink-0 text-muted-foreground"
    /><span class="min-w-0 flex-1">{homeText(lang, "smartReviewHint")}</span
    ><Button size="sm" data-smart-review-hint-open onclick={() => onopen()}
      >{homeText(lang, "smartReviewHintButton")}</Button
    >
  </p>{/if}
