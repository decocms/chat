<script lang="ts">
  import type { Epic } from "../../../shared/room";
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuShortcut from "../../lib/studio/DropdownMenuShortcut.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import { threadDoneKeys } from "./model";
  /**
   * A thread row's menu in the room's inbox (like the room's menu in the rail): a
   * right-click, a long press or Shift+F10 on the row opens it at the pointer,
   * or under the row from the keyboard. One menu for the whole list. The room's
   * name on top of the sidebar has no menu: its buttons are right beside it (RoomActions, Gimenes msg 10178).
   */
  let {
    epic,
    point,
    t,
    onclose,
    oncopy,
    onrename,
    unread = false,
    onread,
    ondismiss,
    onstatus,
    onhooks,
    onkill,
  }: {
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
    /** Open the thread's webhooks (HooksDialog). None: no Webhooks item. */
    onhooks?: () => void;
    /** "Deletar thread" (shared/threadKill.ts). None: you can't kill this thread, and the item is not there. */
    onkill?: () => void;
  } = $props();
  // The menu opens at the pointer: a zero-size box there is its anchor.
  const anchor = $derived({
    getBoundingClientRect: (): DOMRect => {
      const { x, y } = point,
        box = { x, y, width: 0, height: 0 };
      return {
        ...box,
        top: y,
        left: x,
        right: x,
        bottom: y,
        toJSON: () => box,
      };
    },
  });
  const itemClass = "gap-2";
</script>

<!-- No scroll lock (preventScroll): it turns off the pointer on the page, so the finger lifting after a long
     press in the phone's drawer lands on the drawer's backdrop and closes the drawer. -->

<DropdownMenu
  open
  onOpenChange={(open) => {
    if (!open) onclose();
  }}
>
  <DropdownMenuContent
    customAnchor={anchor}
    preventScroll={false}
    side="bottom"
    align="start"
    sideOffset={2}
    data-thread-menu={epic.id}
    aria-label={t("Ações de {name}", { name: epic.title })}
    class={cn(studioType, "w-56")}
    onCloseAutoFocus={(event) => event.preventDefault()}
  >
    <DropdownMenuItem class={itemClass} data-thread-menu-link onSelect={oncopy}
      ><Icon icon="link-01" />{t("Copiar link da thread")}</DropdownMenuItem
    >
    {#if onrename}<DropdownMenuItem
        class={itemClass}
        data-thread-menu-rename
        onSelect={onrename}
        ><Icon icon="pencil-01" />{t("Renomear thread")}</DropdownMenuItem
      >{/if}
    {#if onread}<DropdownMenuItem
        class={itemClass}
        data-thread-menu-read={unread ? "read" : "unread"}
        onSelect={() => onread(unread)}
        >{#if unread}<Icon icon="check-circle" />{t(
            "Marcar como lida",
          )}{:else}<Icon icon="mail-01" />{t(
            "Marcar como não lida",
          )}{/if}</DropdownMenuItem
      >{/if}
    {#if ondismiss}<DropdownMenuItem
        class={itemClass}
        data-thread-menu-dismiss
        onSelect={ondismiss}
        ><Icon icon="bell-off-01" />{t("Não tenho interesse")}</DropdownMenuItem
      >{/if}
    {#if onstatus}<DropdownMenuItem
        class={itemClass}
        data-thread-menu-status={epic.done ? "reopen" : "done"}
        onSelect={onstatus}
        >{#if epic.done}<Icon icon="refresh-cw-01" />{t(
            "Reabrir thread",
          )}{:else}<Icon icon="check-circle" />{t(
            "Marcar como feita",
          )}{/if}<DropdownMenuShortcut>{threadDoneKeys()}</DropdownMenuShortcut
        ></DropdownMenuItem
      >{/if}
    {#if onhooks}<DropdownMenuItem
        class={itemClass}
        data-thread-menu-hooks
        onSelect={onhooks}><Icon icon="zap" />{t("Webhooks")}</DropdownMenuItem
      >{/if}
    {#if onkill}<DropdownMenuSeparator /><DropdownMenuItem
        class={itemClass}
        variant="destructive"
        data-thread-menu-kill
        onSelect={onkill}
        ><Icon icon="trash-01" />{t("Deletar thread")}</DropdownMenuItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
