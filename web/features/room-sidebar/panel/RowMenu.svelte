<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import { isSmartInboxId } from "../../../../shared/dm";
  import { canKillThread } from "../../../../shared/threadKill";
  import type { SidebarProps } from "../../../app/sidebar";
  import {
    canRenameThread,
    copyThreadLink,
    dismissThreadNotification,
    killThread,
    toggleThreadDone,
  } from "../threadActions";
  import { canDebate, openDebate } from "../../debate/form";
  import ThreadMenu from "../ThreadMenu.svelte";
  import type { SidebarPanel } from "./panel.svelte";
  /** The menu of one thread's row, and what each item does here. */
  let {
    menu,
    epic,
    at,
    panel,
  }: {
    menu: NonNullable<SidebarPanel["menu"]>;
    epic: Epic;
    at: SidebarProps;
    panel: SidebarPanel;
  } = $props();
  const { owner, say } = $derived(panel);
  const t = $derived(at.vb.t);
  const copy = () => void copyThreadLink(at.room.id, epic.id, say, t);
  const rename = () => panel.rename(epic);
  const status = () => void toggleThreadDone(owner, epic, "menu", say, t);
  const hooks = () => panel.openHooks(epic.id);
  function read(asRead: boolean) {
    at.vb.markRead?.(epic.id, asRead);
    // The open thread reads what it shows: unread, it leaves, as an email does.
    if (!asRead) panel.leave(epic.id);
  }
  function dismiss() {
    const { seenId, at: when } = menu;
    if (!at.scopedForYou?.dismiss?.(epic.id, seenId, when, say))
      void dismissThreadNotification(at.request, epic.id, seenId, say, t);
  }
  function kill() {
    const { id } = epic;
    void killThread(owner, { id }, "menu", say, t, () => panel.leave(id));
  }
  const canDismiss = () =>
    !epic.done &&
    at.room.members.includes(at.room.me) &&
    !at.room.dismissedThreads?.includes(epic.id);
</script>

<ThreadMenu
  {epic}
  point={menu.point}
  {t}
  onclose={panel.closeMenu}
  oncopy={copy}
  onrename={canRenameThread(at.room, epic.id) ? rename : undefined}
  unread={at.vb.boldIn(epic.id)}
  onread={at.vb.markRead ? read : undefined}
  ondismiss={canDismiss() ? dismiss : undefined}
  onstatus={status}
  ondebate={canDebate(at.room, epic) ? () => openDebate(epic.id) : undefined}
  onhooks={isSmartInboxId(at.room.id) ? undefined : hooks}
  onkill={canKillThread(epic, at.room.me) ? kill : undefined}
/>
