<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import {
    roomMenuTrigger,
    type OpenRoomMenu,
  } from "../../app-navigation/roomMenuTrigger";
  import { doneLabel } from "../../broadcasts/model";
  import type { BroadcastCard, ThreadCardModel } from "./cards";
  import CardText from "./CardText.svelte";
  /** A thread's card under the message that started it, with its recipient's button when it is a broadcast. */
  let {
    model,
    broadcast,
    vb,
    open,
    markDone,
    menu,
  }: {
    model: ThreadCardModel;
    broadcast: BroadcastCard | null;
    vb: ChatBridge;
    open: () => void;
    markDone: () => void;
    menu: OpenRoomMenu | undefined;
  } = $props();
  const state = () => broadcast && (broadcast.done ? "done" : "open");
  const asks = () => !!broadcast?.mine && !broadcast.done;
  function press(event: MouseEvent & { currentTarget: EventTarget & Element }) {
    if (event.currentTarget.isConnected) open();
  }
</script>

<div class="relative mt-2 w-full" use:roomMenuTrigger={menu}>
  <Button
    variant="outline"
    data-thread-card={model.epic.id}
    data-thread-card-state={state() ?? undefined}
    class={cn(
      "h-auto w-full justify-start gap-3 rounded-xl p-3 text-left font-normal whitespace-normal select-none",
      asks() && "pb-12",
    )}
    onclick={press}
  >
    <Avatar
      subject={{
        kind: "person",
        email: model.face,
        version: model.face ? vb.avatarVersion(model.face) : undefined,
      }}
      size="sm"
    />
    <CardText {model} {broadcast} {vb} /><Icon
      icon="arrow-right"
      class="text-muted-foreground"
    />
  </Button>
  <!-- Beside the card's button, not in it (a button holds no button), over the room it leaves at its foot. -->
  {#if broadcast && asks()}<Button
      size="sm"
      data-thread-card-done={model.epic.id}
      class="absolute bottom-3 left-14"
      onclick={markDone}
      ><Icon icon="check" />{doneLabel(broadcast.mode, vb.t)}</Button
    >{/if}
</div>
