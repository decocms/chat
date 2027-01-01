<script lang="ts" module>
  import { TERMINAL_KEYS, type TerminalKey } from "./terminalProtocol";

  const KEYS = Object.keys(TERMINAL_KEYS) as TerminalKey[];
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { TerminalSession } from "./terminalSession";

  /** The keys that a phone's keyboard does not have. */
  let {
    owner,
    ticket,
    disabled,
  }: { owner: TerminalSession; ticket: number; disabled: boolean } = $props();
  type On<E> = E & { currentTarget: HTMLElement };
  const send = (key: TerminalKey, button: HTMLElement) => {
    if (button.isConnected && owner.current(ticket)) owner.key(key, ticket);
  };
  // On the way down, and not prevented later: the terminal keeps the focus, and with it the phone's keyboard.
  const press = (key: TerminalKey) => (event: On<PointerEvent>) => {
    event.preventDefault();
    send(key, event.currentTarget);
  };
  /** A click with no pointer: Enter, Space or assistive technology. */
  const pressByKeyboard = (key: TerminalKey) => (event: On<MouseEvent>) => {
    if (event.detail === 0) send(key, event.currentTarget);
  };
</script>

<div class="flex flex-wrap gap-2">
  {#each KEYS as key (key)}<Button
      variant="outline"
      size="sm"
      {disabled}
      onpointerdown={press(key)}
      onclick={pressByKeyboard(key)}>{key}</Button
    >{/each}
</div>
