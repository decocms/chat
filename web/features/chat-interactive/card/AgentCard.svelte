<script lang="ts">
  import CardView from "../CardView.svelte";
  import { cardView } from "../model";
  import type { InteractiveProps } from "../types";

  /** The card that an agent wrote. The room is a new object at each change: the card is read again only when its text
   *  or the room's id changes, so what a person typed in it stays. */
  let { raw, message, room, actions, vb }: InteractiveProps & { raw: string } =
    $props();
  const roomId = $derived(room.id);
  const card = $derived(cardView(raw, roomId));
</script>

{#if card}<CardView {card} {message} {room} {actions} {vb} />{/if}
