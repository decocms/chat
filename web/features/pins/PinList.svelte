<script lang="ts">
  import type { Room } from "../../../shared/room";
  import { pinRows, samePinApp, type PinTarget } from "./model";
  import PinRow from "./PinRow.svelte";
  import type { RowMenu } from "./rowMenu.svelte";
  import type { PinsState } from "./session";
  import type { Translate } from "../../lib/translate";
  import type { PinActions } from "./types";

  /** The pins, and the hidden line that says their menu's keys. */
  let {
    room,
    view,
    live,
    openApp,
    isPressed,
    menu,
    actions,
    t,
  }: {
    room: Room;
    view: PinsState;
    live: boolean;
    openApp: { connection: string; tool: string } | null;
    /** Is this pin in the floating window? */
    isPressed: (id: string) => boolean;
    menu: RowMenu;
    actions: PinActions;
    t: Translate;
  } = $props();
  const rows = $derived(pinRows(room));
  const hintId = () => `pins-hint-${room.id}`;
  const isSelected = (target: PinTarget) =>
    target.kind === "app" && samePinApp(target.app, openApp);
</script>

{#if rows.length}
  <span id={hintId()} class="sr-only">{t("Shift+F10 abre mais ações")}</span>
  <ul class="m-0 flex list-none flex-col p-0">
    {#each rows as { pin, target } (pin.id)}
      <PinRow
        {pin}
        {target}
        roomId={room.id}
        hintId={hintId()}
        {view}
        {live}
        selected={isSelected(target)}
        pressed={isPressed(pin.id)}
        {menu}
        {actions}
        {t}
      />
    {/each}
  </ul>
{/if}
