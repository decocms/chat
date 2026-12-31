<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import type { CallPeer } from "../../../shared/room";
  import ContextMenu from "../../lib/studio/ContextMenu.svelte";
  import CallTileButton from "./CallTileButton.svelte";
  import CallTileMenu from "./CallTileMenu.svelte";
  import type { Stage, TileSize } from "./stage.svelte";

  /** A person in the call. A right-click on another person's tile: "Silenciar pra mim" (only this tab stops playing
   *  their voice), in the stage's dark colors. */
  let { stage, peer, size }: { stage: Stage; peer: CallPeer; size: TileSize } =
    $props();
</script>

{#if stage.isMe(peer.email) || !stage.live}<CallTileButton
    {stage}
    {peer}
    {size}
  />{:else}<ContextMenu>
    <ContextMenuPrimitive.Trigger>
      {#snippet child({ props })}<CallTileButton
          {stage}
          {peer}
          {size}
          menu={props}
        />{/snippet}
    </ContextMenuPrimitive.Trigger>
    <CallTileMenu {stage} email={peer.email} />
  </ContextMenu>{/if}
