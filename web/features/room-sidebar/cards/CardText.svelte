<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Badge from "../../../lib/studio/Badge.svelte";
  import {
    broadcastLine,
    newsText,
    threadLine,
    type BroadcastCard,
    type ThreadCardModel,
  } from "./cards";
  /** What a thread's card says: its title, what is new, and its state. */
  let {
    model,
    broadcast,
    vb,
  }: {
    model: ThreadCardModel;
    broadcast: BroadcastCard | null;
    vb: ChatBridge;
  } = $props();
</script>

<span class="min-w-32 flex-1"
  ><span class="flex items-start gap-2"
    ><strong class="min-w-0 flex-1 font-medium wrap-anywhere"
      >{model.epic.title}</strong
    >{#if model.news > 0}<Badge
        variant="lime"
        size="sm"
        data-thread-card-news={model.news}
        class="mt-px text-brand-lime-text">{newsText(model.news, vb)}</Badge
      >{/if}</span
  >{#if broadcast}<small
      data-thread-card-broadcast
      class="block text-xs text-muted-foreground"
      >{broadcastLine(broadcast, vb)}</small
    >{/if}<small class="block text-xs text-muted-foreground"
    >{threadLine(model, vb)}</small
  ></span
>
