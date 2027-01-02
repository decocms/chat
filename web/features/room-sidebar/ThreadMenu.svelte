<script lang="ts" module>
  import type { Epic } from "../../../shared/room";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  type ThreadMenuProps = {
    epic: Pick<Epic, "id" | "title" | "done">;
    point: MenuPoint;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** The menu closed (Escape, a click outside, or an item). */
    onclose: () => void;
    oncopy: () => void;
    /** "Renomear thread": the rename dialog (ThreadRenameDialog). None: you can't rename it here. */
    onrename?: () => void;
    /** The thread has something new for you (select.ts threadBold): the read item marks it read, else unread. */
    unread?: boolean;
    /** "Marcar como lida" (true) or "Marcar como não lida" (false). None: no read item. */
    onread?: (read: boolean) => void;
    ondismiss?: () => void;
    /** Done, or open again. None: no status item (the thread's card in the chat). */
    onstatus?: () => void;
    /** "Liberar conversa": the debate's form (web/features/debate). None: no item (done, or a debate is open). */
    ondebate?: () => void;
    /** Open the thread's webhooks (HooksDialog). None: no Webhooks item. */
    onhooks?: () => void;
    /** "Deletar thread" (shared/threadKill.ts). None: you can't kill this thread, and the item is not there. */
    onkill?: () => void;
  };
</script>

<script lang="ts">
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import { cn } from "../../lib/studio/cn";
  import { atPointer } from "../app-navigation/menus/pointer";
  import { threadDoneKeys } from "./model";
  import ThreadMenuItem from "./thread/ThreadMenuItem.svelte";
  /**
   * A thread row's menu in the room's inbox (like the room's menu in the rail): a
   * right-click, a long press or Shift+F10 on the row opens it at the pointer,
   * or under the row from the keyboard. One menu for the whole list. The room's
   * name on top of the sidebar has no menu: its buttons are right beside it (RoomActions, Gimenes msg 10178).
   */
  const props: ThreadMenuProps = $props();
  const closed = (open: boolean) => {
    if (!open) props.onclose();
  };
  const name = () => props.t("Ações de {name}", { name: props.epic.title });
  const read = () => props.onread?.(!!props.unread);
  const keepFocus = (event: Event) => event.preventDefault();
</script>

<!-- No scroll lock (preventScroll): it turns off the pointer on the page, so the finger lifting after a long
     press in the phone's drawer lands on the drawer's backdrop and closes the drawer. -->

<DropdownMenu open onOpenChange={closed}>
  <DropdownMenuContent
    customAnchor={atPointer(props.point)}
    preventScroll={false}
    side="bottom"
    align="start"
    sideOffset={2}
    data-thread-menu={props.epic.id}
    aria-label={name()}
    class={cn(studioType, "w-56")}
    onCloseAutoFocus={keepFocus}
  >
    <ThreadMenuItem
      data-thread-menu-link
      icon="link-01"
      label={props.t("Copiar link da thread")}
      onSelect={props.oncopy}
    />
    {#if props.onrename}<ThreadMenuItem
        data-thread-menu-rename
        icon="pencil-01"
        label={props.t("Renomear thread")}
        onSelect={props.onrename}
      />{/if}
    {#if props.onread}<ThreadMenuItem
        data-thread-menu-read={props.unread ? "read" : "unread"}
        icon={props.unread ? "check-circle" : "mail-01"}
        label={props.t(
          props.unread ? "Marcar como lida" : "Marcar como não lida",
        )}
        onSelect={read}
      />{/if}
    {#if props.ondismiss}<ThreadMenuItem
        data-thread-menu-dismiss
        icon="bell-off-01"
        label={props.t("Não tenho interesse")}
        onSelect={props.ondismiss}
      />{/if}
    {#if props.onstatus}<ThreadMenuItem
        data-thread-menu-status={props.epic.done ? "reopen" : "done"}
        icon={props.epic.done ? "refresh-cw-01" : "check-circle"}
        label={props.t(
          props.epic.done ? "Reabrir thread" : "Marcar como feita",
        )}
        keys={threadDoneKeys()}
        onSelect={props.onstatus}
      />{/if}
    {#if props.ondebate}<ThreadMenuItem
        data-thread-menu-debate
        icon="message-dots-square"
        label={props.t("Liberar conversa")}
        onSelect={props.ondebate}
      />{/if}
    {#if props.onhooks}<ThreadMenuItem
        data-thread-menu-hooks
        icon="zap"
        label={props.t("Webhooks")}
        onSelect={props.onhooks}
      />{/if}
    {#if props.onkill}<DropdownMenuSeparator /><ThreadMenuItem
        data-thread-menu-kill
        variant="destructive"
        icon="trash-01"
        label={props.t("Deletar thread")}
        onSelect={props.onkill}
      />{/if}
  </DropdownMenuContent>
</DropdownMenu>
