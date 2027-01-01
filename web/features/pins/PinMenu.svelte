<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/cn";
  import type { PinTarget } from "./model";
  import { pinMenuId, type RowMenu } from "./rowMenu.svelte";
  import type { Translate } from "../../lib/translate";
  import type { PinActions } from "./types";
  import { menuName } from "./words";

  /** A pin's menu: open it, copy its link, "Desafixar". */
  let {
    id,
    roomId,
    target,
    pending,
    menu,
    actions,
    t,
  }: {
    id: string;
    roomId: string;
    target: PinTarget;
    /** A pin is being added or removed: "Desafixar" waits. */
    pending: boolean;
    menu: RowMenu;
    actions: PinActions;
    t: Translate;
  } = $props();
  const contentClass = cn(
    studioType,
    "z-50 m-0 box-border min-w-44 max-w-[calc(100vw-16px)] rounded-lg border border-solid border-border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none",
  );
  const itemClass =
    "relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-hidden data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50";
  const removeClass = cn(
    itemClass,
    "text-destructive-text data-highlighted:bg-destructive/10 data-highlighted:text-destructive-text",
  );
  const focusFirst = (event: Event) =>
    menu.focusFirstItem(event, pinMenuId(roomId, id));
  const openInNewTab = () => {
    if (target.kind === "link") actions.openInNewTab(target.href);
  };
  const copyLink = () => {
    if (target.kind === "link") actions.copyLink(target.href);
  };
  const open = () => actions.activate(id);
  const remove = () => actions.remove(id);
</script>

<ContextMenu.Portal>
  <ContextMenu.Content
    id={pinMenuId(roomId, id)}
    data-pin-menu={id}
    aria-label={menuName(t, target.label)}
    collisionPadding={8}
    onOpenAutoFocus={focusFirst}
    onInteractOutside={menu.dismissedOutside}
    class={contentClass}
  >
    {#if target.kind === "link"}
      <ContextMenu.Item class={itemClass} onSelect={openInNewTab}
        >{t("Abrir em nova aba")}</ContextMenu.Item
      >
      <ContextMenu.Item class={itemClass} onSelect={copyLink}
        >{t("Copiar link")}</ContextMenu.Item
      >
    {:else if target.kind !== "unavailable"}
      <ContextMenu.Item class={itemClass} onSelect={open}
        >{t("Abrir")}</ContextMenu.Item
      >
    {/if}
    {#if target.kind !== "unavailable"}
      <ContextMenu.Separator class="-mx-1 my-1 h-px bg-border" />
    {/if}
    <ContextMenu.Item
      class={removeClass}
      data-pin-unpin
      disabled={pending}
      onSelect={remove}>{t("Desafixar")}</ContextMenu.Item
    >
  </ContextMenu.Content>
</ContextMenu.Portal>
