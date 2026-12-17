<script lang="ts">
  // Over the smart Inbox's composer, with no agent of yours on there: one slim banner (Pamela, 2026-12-17). chat's
  // summary of the day needs no agent (Book.inboxBrief); an agent adds drafts and help with what is stuck. "Ligar"
  // opens "Seus agents", whose switch is one click; × closes it for this room on this device (hintDismiss). It has no
  // height in the layout (it floats over the end of the chat), so it never moves the composer. Hidden until the agents'
  // list answered, so it does not flash, and gone once an agent of yours is on here.
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { homeText } from "../home/copy";
  import { reviewLinked } from "./agents";
  import { dismissHint, hintDismissed } from "./hintDismiss";
  let {
    owner,
    account,
    room,
    lang = "pt",
    onopen,
  }: {
    owner: RoomAgentSession;
    account: string | undefined;
    room: string;
    lang?: "pt" | "en";
    onopen: () => void;
  } = $props();
  const agents = $derived(owner.state);
  const data = $derived($agents.data);
  let closed = $state<string | null>(null);
  const hidden = $derived(
    closed === `${account}:${room}` || hintDismissed(account, room),
  );
  function close() {
    dismissHint(account, room);
    closed = `${account}:${room}`;
  }
</script>

{#if data && !reviewLinked(data) && !hidden}<!-- Not over the floating composer of a full-screen pane: there it would add the slot's gap. -->
  <div class="relative h-0 in-data-composer-floating:hidden">
    <div
      data-smart-review-hint
      class="absolute inset-x-0 bottom-0 mx-3 mb-2 flex h-9 items-center gap-2 rounded-full border border-border bg-card pr-1 pl-2.5 text-xs text-muted-foreground shadow-sm md:mx-2"
    >
      <span
        class="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"
        ><Icon icon="stars-01" size={12} /></span
      ><span class="min-w-0 flex-1 truncate"
        >{homeText(lang, "smartReviewHint")}</span
      ><Button
        size="sm"
        variant="outline"
        class="h-7 rounded-full px-3"
        data-smart-review-hint-open
        onclick={() => onopen()}
        >{homeText(lang, "smartReviewHintButton")}</Button
      ><button
        type="button"
        data-smart-review-hint-close
        aria-label={homeText(lang, "smartReviewHintClose")}
        title={homeText(lang, "smartReviewHintClose")}
        class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        onclick={close}><Icon icon="x" size={14} /></button
      >
    </div>
  </div>{/if}
