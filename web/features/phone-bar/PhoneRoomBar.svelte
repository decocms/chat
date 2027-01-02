<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import { BarTurns } from "./barTurns.svelte";
  import type { PhoneRoomMapProps } from "./map/types";
  import { PhonePlace, type PhonePlaceProps } from "./place.svelte";
  import PhoneRoomMap from "./PhoneRoomMap.svelte";
  /**
   * The phone's bar in a room (docs/design.md, "The phone's bottom bar"), in its two places outside a conversation's
   * field: alone at the foot of a list, of a pane and of a conversation where nobody writes, and at the foot of the drawer
   * that it opens. It takes the place of the room's top bar and of its foot bar, for the people who have the flag
   * (src/flags.ts `phoneBarOn`). In a conversation it is in the field's pill (ComposerHere). The search has only its
   * field, at the top (RoomHeader).
   */
  const props: PhonePlaceProps &
    Omit<PhoneRoomMapProps, "at"> & {
      composing: boolean;
      /** The bar is in the field's pill. */
      docked: boolean;
      /** The bar (PhoneRoomRow). `returns`: it comes back in the place of the composer that closed. */
      row: Snippet<[returns: boolean]>;
    } = $props();
  const { layer, state: geometry } = untrack(() => props.layout);
  const at = new PhonePlace(
    props,
    () => geometry.current,
    () => docDecisionsOpen.current,
  );
  const turns = new BarTurns(
    () => at.here,
    () => props.composing,
    () => props.current(),
  );
  function closeComposer(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !props.composing ||
      // A dialog over the composer has its own Escape.
      layer.current === "dialog" ||
      !props.current()
    )
      return;
    event.preventDefault();
    props.layout.closeLayer();
  }
</script>

<svelte:window
  onfocusin={turns.noteFocus}
  onkeydowncapture={turns.noteKey}
  onpointerdowncapture={turns.notePointer}
  onclickcapture={turns.noteClose}
  onkeydown={closeComposer}
/>

{#if !props.docked && at.here !== "search"}{@render props.row(
    turns.returns,
  )}{/if}
<PhoneRoomMap {...props} {at} />
