<script lang="ts">
  import type { SidebarProps } from "../../../app/sidebar";
  import HooksDialog from "../../hooks/HooksDialog.svelte";
  import { renameThread } from "../threadActions";
  import ThreadRenameDialog from "../ThreadRenameDialog.svelte";
  import { peopleOf } from "./drawn";
  import type { SidebarPanel } from "./panel.svelte";
  /** The dialogs that a thread's menu opens: its new name, and its webhooks. */
  let { at, panel }: { at: SidebarProps; panel: SidebarPanel } = $props();
  const { id, title } = $derived(panel.renaming);
  const rename = (next: string) =>
    void renameThread(panel.owner, { id }, next, panel.say, at.vb.t);
  const hooksOpen = (open: boolean) => {
    if (!open) panel.closeHooks();
  };
</script>

{#if id}<ThreadRenameDialog
    bind:open={() => panel.renameOpen, panel.setRenameOpen}
    {title}
    t={at.vb.t}
    onsave={rename}
  />{/if}
{#if panel.hooksFor}<HooksDialog
    open
    onOpenChange={hooksOpen}
    roomId={at.room.id}
    thread={panel.hooksFor}
    t={at.vb.t}
    ago={at.vb.ago}
    people={peopleOf(at.room, at.vb.name)}
  />{/if}
