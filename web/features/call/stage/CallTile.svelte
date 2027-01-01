<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import ContextMenu from "../../../lib/studio/ContextMenu.svelte";
  import type { CallSession } from "../session";
  import CallTileButton, { type TileProps } from "./CallTileButton.svelte";
  import CallTileMenu from "./CallTileMenu.svelte";

  /** A person in the call. A right-click on another person's tile: "Silenciar pra mim" (only this tab stops playing
   *  their voice), in the stage's dark colors. */
  let {
    live,
    call,
    ...button
  }: TileProps & { live: boolean; call: CallSession } = $props();
</script>

{#if button.person.mine || !live}<CallTileButton
    {...button}
  />{:else}<ContextMenu>
    <ContextMenuPrimitive.Trigger>
      {#snippet child({ props })}<CallTileButton
          {...button}
          menu={props}
        />{/snippet}
    </ContextMenuPrimitive.Trigger>
    <CallTileMenu
      email={button.person.email}
      name={button.person.name}
      silenced={button.person.silenced}
      {call}
      t={button.t}
    />
  </ContextMenu>{/if}
