<script lang="ts">
  import MessageCard from "./MessageCard.svelte";
  import MessageChoices from "./MessageChoices.svelte";
  import PollView from "./PollView.svelte";
  import type { InteractiveProps } from "./types";

  /** What a message asks for: a card, a question or a permission, a poll. */
  let { message, room, actions, vb }: InteractiveProps = $props();
  const poll = $derived(message.poll ? room.polls?.[message.poll] : undefined);
</script>

{#key `${room.id}:${room.me}:${message.id}:${message.thread}`}
  <MessageCard {message} {room} {actions} {vb} />
  <MessageChoices {message} {room} {actions} {vb} />
  {#if poll}<PollView {poll} {message} {room} {actions} {vb} />{/if}
{/key}
