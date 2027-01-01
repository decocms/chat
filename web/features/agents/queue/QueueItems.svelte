<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { Room } from "../../../../shared/room";
  import type { AgentPhase } from "../model";
  import type { RoomAgentSession } from "../room";
  import { roomAgentText, type RoomAgentCopyKey } from "../roomCopy";
  import type { AgentFormatting } from "../types";
  import QueueRow from "./QueueRow.svelte";
  import {
    FEW_ITEMS,
    placeOf,
    type QueueItem,
    type QueueLanguage,
  } from "./waiting";
  /** "Fila": the first `shown` items, "mais" and "menos", and how the last dismiss went. */
  let {
    items,
    shown = $bindable(),
    room,
    phase,
    owner,
    vb,
    lang,
    onopen,
  }: {
    items: QueueItem[];
    shown: number;
    room: Room | null;
    /** Of the dismiss. */
    phase: AgentPhase;
    owner: RoomAgentSession;
    vb: AgentFormatting;
    lang: QueueLanguage;
    onopen: (id: number, thread: string) => void;
  } = $props();
  const text = (key: RoomAgentCopyKey) => roomAgentText(lang, key);
  const dismiss = (id: number) => void owner.dismiss(id);
  const review = () => owner.reviewDismiss();
  const showMore = () => {
    shown += 20;
  };
  const showFew = () => {
    shown = FEW_ITEMS;
  };
</script>

<section class="grid gap-1" aria-label={text("queue")}>
  <h4 class="m-0 text-xs font-medium text-muted-foreground">
    {text("queue")}
  </h4>
  {#each items.slice(0, shown) as item (item.message.id)}<QueueRow
      {item}
      {lang}
      title={`${placeOf(item, room, lang)} · ${vb.ago(item.message.ts)}`}
      locked={phase === "pending" || phase === "unconfirmed"}
      {onopen}
      ondismiss={dismiss}
    />{:else}<p class="m-0 text-xs text-muted-foreground">
      {text("queueEmpty")}
    </p>{/each}
  {#if items.length > shown}<Button
      variant="ghost"
      size="sm"
      class="justify-self-start"
      onclick={showMore}>{text("more")} ({items.length - shown})</Button
    >{/if}{#if shown > FEW_ITEMS}<Button
      variant="ghost"
      size="sm"
      class="justify-self-start"
      onclick={showFew}>{text("less")}</Button
    >{/if}
  {#if phase === "error"}<p
      role="alert"
      class="m-0 text-xs text-destructive-text"
    >
      {text("failed")}
    </p>{:else if phase === "unconfirmed"}<p role="status" class="m-0 text-xs">
      {text("unconfirmed")}
    </p>
    <Button
      variant="outline"
      size="sm"
      class="justify-self-start"
      onclick={review}>{text("reviewed")}</Button
    >{/if}
</section>
