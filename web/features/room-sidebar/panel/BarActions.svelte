<script lang="ts">
  import type { SidebarProps } from "../../../app/sidebar";
  import { threadsBarShortcut } from "../../app-navigation/shortcut";
  import RoomNewThread from "../RoomNewThread.svelte";
  import BarButton from "./BarButton.svelte";
  import type { SidebarPanel } from "./panel.svelte";
  /** The top bar's +: Nova thread in this room (msg 4765). Then ◫ (Pamela, thread a2bc8406, mock "sidebar-box"): with
   *  the box open it closes it, as ⌘\ does; while the closed box peeks over the chat (B), it keeps it open (A). */
  let {
    fab,
    at,
    panel,
  }: {
    /** The phone's floating +. */
    fab: boolean;
    at: SidebarProps;
    panel: SidebarPanel;
  } = $props();
  const member = () => at.room.members.includes(at.room.me);
  const hint = (words: string) => `${at.vb.t(words)} (${threadsBarShortcut})`;
</script>

{#if member()}<RoomNewThread
    {fab}
    room={at.room.id}
    title={at.room.book.title}
    known={at.room}
    request={at.request}
    onopen={panel.open}
    t={at.vb.t}
  />{/if}{#if !fab && at.onpin}<BarButton
    label={hint("Fixar a barra aberta")}
    data-threads-pin
    onclick={at.onpin}
  />{:else if !fab && at.onclosebar}<BarButton
    label={hint("Recolher threads")}
    data-threads-close
    onclick={at.onclosebar}
  />{/if}
