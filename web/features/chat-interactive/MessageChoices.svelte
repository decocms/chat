<script lang="ts">
  import ChoicesView from "./ChoicesView.svelte";
  import { choicesOf, permissionAsk } from "./model";
  import PermissionAsk from "./PermissionAsk.svelte";
  import type { InteractiveProps } from "./types";

  /** An agent's question: a permission (Aprovar, Negar), or its options. */
  let { message, room, actions, vb }: InteractiveProps = $props();
  const raw = $derived(message.choices);
  const choices = $derived(choicesOf(raw));
</script>

{#if choices}{#if permissionAsk(message)}<PermissionAsk
      {choices}
      {message}
      {room}
      {actions}
      {vb}
    />{:else}<ChoicesView {choices} {message} {room} {actions} {vb} />{/if}{/if}
