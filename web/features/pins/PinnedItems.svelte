<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { onDestroy, tick } from "svelte";
  import { ContextMenu } from "bits-ui";
  import type { Attachment, Room } from "../../../shared/room";
  import type { SendRoomCommand } from "../../../shared/commands";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import { copyChatText } from "../chat/clipboard";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { studioType } from "../../lib/components/type";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import { cn } from "../../lib/studio/utils";
  import LiveFrame from "./LiveFrame.svelte";
  import { readable, type Readable } from "svelte/store";
  import { resolvePin, samePinApp, type PinAppTarget } from "./model";
  import {
    closePinDraft,
    openPinDraft,
    removePinnedItem,
    requestPinnedFiles,
    submitPinDraft,
    updatePinDraft,
    type PinDraft,
    type PinIssue,
    type PinsSession,
  } from "./session";

  let {
    room,
    session,
    send,
    request,
    onopenfile,
    onopenapp,
    activeApp,
    t,
  }: {
    room: Room;
    session: PinsSession;
    send: SendRoomCommand;
    request: RequestRoomCommand;
    onopenfile: (file: Attachment) => void;
    onopenapp: (app: PinAppTarget) => void;
    /** The app open in the right pane, if any; its pinned row is shown selected. */
    activeApp?: Readable<{ connection: string; tool: string } | null>;
    t: (text: string, vars?: Record<string, string | number>) => string;
  } = $props();
  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });
  function interactive() {
    return !disposed && session.active && session.roomId === room.id;
  }
  function updateDraft(patch: Partial<PinDraft>) {
    if (interactive()) updatePinDraft(session, patch);
  }
  function escape(event: KeyboardEvent) {
    if (!interactive() || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    void close();
  }
  function retryFiles() {
    if (interactive()) requestPinnedFiles(session, room, send, true);
  }
  // Unpinning removes the row the menu returns focus to; once it is gone, focus moves to a neighbour.
  let refocus: { id: string; index: number } | null = null;
  function remove(id: string) {
    if (!interactive()) return;
    refocus = { id, index: rows.findIndex((row) => row.pin.id === id) };
    void removePinnedItem(session, room.id, id, request);
  }
  let sectionElement: HTMLElement | null = $state(null);
  $effect(() => {
    const ids = rows.map((row) => row.pin.id);
    if (!refocus || ids.includes(refocus.id)) return;
    const { index } = refocus;
    refocus = null;
    void tick().then(() => {
      const active = document.activeElement;
      // Only when focus was lost with the row; never steal it from wherever the person moved on to.
      if (
        disposed ||
        (active && active !== document.body && active.isConnected)
      )
        return;
      const next = ids[Math.min(Math.max(index, 0), ids.length - 1)];
      const row = [
        ...(sectionElement?.querySelectorAll<HTMLElement>("[data-pin-id]") ??
          []),
      ].find((element) => element.dataset.pinId === next);
      (
        row?.querySelector<HTMLElement>("[data-context-menu-trigger]") ??
        addButton ??
        sectionElement
      )?.focus();
    });
  });
  function openInNewTab(href: string) {
    if (interactive()) window.open(href, "_blank", "noopener,noreferrer");
  }
  // What the last "Copiar link" did, shown under the list for a moment (a failure stays until the next copy).
  let copyResult: "copied" | "failed" | null = $state(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let copySequence = 0;
  onDestroy(() => clearTimeout(copyTimer));
  async function copyLink(href: string) {
    if (!interactive()) return;
    const token = ++copySequence;
    clearTimeout(copyTimer);
    copyResult = null;
    try {
      await copyChatText(href);
      if (disposed || token !== copySequence) return;
      copyResult = "copied";
      navigator.vibrate?.(15);
      copyTimer = setTimeout(() => {
        if (token === copySequence) copyResult = null;
      }, 2500);
    } catch {
      if (!disposed && token === copySequence) copyResult = "failed";
    }
  }

  // Row menu: right-click (bits-ui), a ~500ms touch long press, or Shift+F10 / the ContextMenu key.
  // Every route ends in one contextmenu event on the row, so bits-ui positions and opens it the same way.
  let menuPin: string | null = $state(null);
  let keyboardMenu = false;
  const LONG_PRESS_MS = 500;
  const LONG_PRESS_SLOP = 8;
  let press: {
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
  } | null = null;
  // A long press that opened the menu must not also count as a tap on the row when the finger lifts.
  let swallowClick = false;
  function showMenu(element: HTMLElement, x: number, y: number) {
    element.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
      }),
    );
  }
  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  onDestroy(cancelPress);
  function rowTrigger(
    props: Record<string, unknown>,
    id: string,
    menuOnly = false,
  ) {
    // bits-ui's own touch handling waits 700ms and cancels on any jitter; this row uses its own.
    const {
      onpointerdown: _down,
      onpointermove: _move,
      onpointerup: _up,
      onpointercancel: _cancel,
      ...rest
    } = props;
    return {
      ...rest,
      tabindex: 0,
      "aria-keyshortcuts": "Shift+F10",
      "aria-describedby": hintId,
      // A row whose only action is its menu (a broken target) is a menu button: Enter and Space open it too.
      ...(menuOnly ? { role: "button", "aria-haspopup": "menu" as const } : {}),
      onpointerdown(event: PointerEvent) {
        swallowClick = false;
        cancelPress();
        if (event.pointerType === "mouse" || !interactive()) return;
        const element = event.currentTarget as HTMLElement;
        const { clientX: x, clientY: y } = event;
        press = {
          x,
          y,
          timer: setTimeout(() => {
            press = null;
            if (disposed || !element.isConnected || menuPin === id) return;
            swallowClick = true;
            showMenu(element, x, y);
          }, LONG_PRESS_MS),
        };
      },
      onpointermove(event: PointerEvent) {
        if (
          press &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) >
            LONG_PRESS_SLOP
        )
          cancelPress();
      },
      onpointerup: cancelPress,
      onpointercancel: cancelPress,
      onkeydown(event: KeyboardEvent) {
        if (
          !(event.key === "F10" && event.shiftKey) &&
          event.key !== "ContextMenu" &&
          !(menuOnly && (event.key === "Enter" || event.key === " "))
        )
          return;
        event.preventDefault();
        if (!interactive()) return;
        const element = event.currentTarget as HTMLElement;
        const rect = element.getBoundingClientRect();
        keyboardMenu = true;
        showMenu(element, rect.left + 12, rect.bottom);
      },
      oncontextmenu(event: MouseEvent) {
        // A row left over from a closed session (whose disabled flag may lag) opens nothing.
        if (!interactive()) {
          cancelPress();
          event.preventDefault();
          return;
        }
        // A platform long press (Android) also fires contextmenu; one menu, and no tap after it.
        if (press) swallowClick = true;
        cancelPress();
        // Right-clicking another row moves the menu there; no click to swallow.
        dismissedAt = -Infinity;
        if (event.isTrusted) keyboardMenu = false;
        (rest.oncontextmenu as ((event: MouseEvent) => void) | undefined)?.(
          event,
        );
      },
    };
  }
  // Pressing another row only dismisses an open menu (like a native one); the press is not also a click on it.
  let dismissedAt = -Infinity;
  function dismissedByRow(event: PointerEvent) {
    if (
      event.target instanceof Element &&
      event.target.closest("[data-pins] [data-pin-id]")
    )
      dismissedAt = performance.now();
  }
  function swallowLongPressClick(event: MouseEvent) {
    // Keyboard activation (Enter/Space) is never the end of a press.
    if (event.detail === 0) return;
    if (swallowClick) {
      // The finger lifting after a long press: keep the menu it just opened.
      swallowClick = false;
      event.preventDefault();
      return;
    }
    // A mouse press dismissed the menu just before this click; a tap dismisses here, on the click
    // (bits-ui would skip its own dismissal for a click whose default is prevented).
    if (menuPin === null && performance.now() - dismissedAt >= 1000) return;
    menuPin = null;
    dismissedAt = -Infinity;
    event.preventDefault();
  }
  const menuId = (id: string) => `pin-menu-${room.id}-${id}`;
  function focusFirstItem(event: Event, id: string) {
    // Opened from the keyboard: start on the first item, like a menu button.
    if (!keyboardMenu) return;
    keyboardMenu = false;
    const first = document
      .getElementById(menuId(id))
      ?.querySelector<HTMLElement>("[role=menuitem]:not([data-disabled])");
    if (!first) return;
    event.preventDefault();
    first.focus();
  }
  const menuItemClass =
    "relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-hidden data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50";
  const pinState = $derived(session.state);
  const noApp = readable(null);
  const openApp = $derived(activeApp ?? noApp);
  // Row: [kind icon] label / detail [marker]. The marker says what a click does:
  // "external" leaves deco.chat in a new tab, the chevron opens inside it.
  // The inbox row's anatomy (room-sidebar/InboxRow.svelte, Gimenes #8691): the same box (px-3 py-2.5, gap-2.5), the
  // icon in the thread avatar's column and size (size-8, a phone's size-10), a title line and a detail line, so the
  // pins and the threads under them read as one list.
  const rowClass =
    "group/pin relative z-[1] flex h-auto min-w-0 flex-1 items-center gap-2.5 rounded-none border-0 bg-transparent px-3 py-2.5 font-sans text-sm text-inherit no-underline outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring max-md:py-3";
  const kindClass =
    "inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted max-md:size-10";
  const markerClass =
    "size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/pin:opacity-100 group-focus-visible/pin:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none";
  const rows = $derived(
    (room.pins ?? []).map((pin) => ({ pin, target: resolvePin(pin, room) })),
  );
  const unknownFiles = $derived(
    rows.some((row) => row.target.kind === "file-unloaded"),
  );
  let fileToOpen: string | null = $state(null);
  let requestedFrom = $state.raw<PinsSession | null>(null);
  const live = $derived(session.active && session.roomId === room.id);
  let urlInput: HTMLInputElement | null = $state(null);
  let addButton: HTMLButtonElement | null = $state(null);
  const fieldId = $derived(`pin-url-${room.id}`);
  const hintId = $derived(`pins-hint-${room.id}`);
  /** Never the server's text (snackbar/errors.ts): a refusal's own line, else the action's. */
  const issueTitle = (issue: PinIssue) =>
    t(
      issue.kind === "rejected"
        ? errorText(issue.detail, "Não deu para atualizar os fixados.")
        : {
            "invalid-link": "Use um link http ou https válido.",
            offline: "Sem conexão. Reconectando…",
            "send-failed": "Não deu para fixar.",
            unconfirmed:
              "Ainda não recebi confirmação. Confira os fixados antes de tentar de novo.",
            "already-pinned": "Este link já está nos fixados.",
          }[issue.kind],
    );

  $effect(() => {
    if (disposed || !fileToOpen) return;
    if (
      requestedFrom !== session ||
      !session.active ||
      session.roomId !== room.id
    ) {
      fileToOpen = null;
      requestedFrom = null;
      return;
    }
    const pin = room.pins?.find(
      (pin) => pin.id === fileToOpen && pin.kind === "file",
    );
    if (!pin) {
      fileToOpen = null;
      requestedFrom = null;
      return;
    }
    const target = resolvePin(pin, room);
    if (target.kind === "file") {
      fileToOpen = null;
      requestedFrom = null;
      onopenfile(target.file);
    } else if (room.filesAll) {
      fileToOpen = null;
      requestedFrom = null;
    }
  });
  async function open() {
    if (!interactive()) return;
    const current = session;
    openPinDraft(current);
    await tick();
    if (
      !disposed &&
      session === current &&
      current.active &&
      current.roomId === room.id &&
      urlInput?.isConnected
    )
      urlInput.focus();
  }
  async function close() {
    if (!interactive()) return;
    const current = session;
    closePinDraft(current);
    await tick();
    if (
      !disposed &&
      session === current &&
      current.active &&
      current.roomId === room.id &&
      addButton?.isConnected
    )
      addButton.focus();
  }
  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (interactive()) void submitPinDraft(session, room.id, request);
  }
  /** The live pin open in the floating window (this tab only). */
  let liveOpen = $state<string | null>(null);
  const liveTarget = $derived.by(() => {
    const pin = liveOpen ? room.pins?.find((pin) => pin.id === liveOpen) : null;
    const target = pin ? resolvePin(pin, room) : null;
    return target?.kind === "live" ? target : null;
  });
  function activate(id: string) {
    if (!interactive()) return;
    // Resolve again at the action boundary; a removed pin/file is not kept alive by a stale row closure.
    const pin = room.pins?.find((pin) => pin.id === id);
    if (!pin) return;
    const target = resolvePin(pin, room);
    if (target.kind === "file") onopenfile(target.file);
    if (target.kind === "app") onopenapp(target.app);
    if (target.kind === "live") liveOpen = liveOpen === id ? null : id;
    if (target.kind === "file-unloaded") {
      requestedFrom = session;
      fileToOpen = id;
      requestPinnedFiles(session, room, send, !$pinState.filesPending);
    }
  }
</script>

{#snippet text(label: string, detail: string)}<span
    class="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
    data-pin-text
    ><span class="h-5 min-w-0 truncate text-[13px] leading-5 font-medium"
      >{label}</span
    ><span
      class="h-[18px] min-w-0 truncate text-xs leading-[18px] font-normal text-muted-foreground"
      >{detail}</span
    ></span
  >{/snippet}

<!-- In the sidebar it takes its full height: the whole sidebar scrolls, never a list inside it. -->
<section
  class="shrink-0 space-y-0.5 bg-sidebar font-sans text-sm leading-5 text-sidebar-foreground outline-none"
  aria-label={t("Fixados")}
  bind:this={sectionElement}
  tabindex="-1"
  data-pins
>
  <!-- Variant B with C's copy (Gimenes): no "Fixados" label, a compact add row on top at every count, its dashed
       tile in the pin icon's column (24px tall) so its text lines up with the pin titles below. -->
  <button
    type="button"
    data-pin-add
    aria-label={t("Fixar um link")}
    class="group/add relative flex w-full min-w-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent px-3 py-1.5 text-left font-sans text-muted-foreground outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:transition-colors before:duration-150 before:content-[''] hover:text-sidebar-foreground hover:before:bg-sidebar-accent/70 focus-visible:before:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:before:transition-none"
    bind:this={addButton}
    disabled={!live}
    onclick={open}
  >
    <span
      class="relative z-[1] inline-grid h-6 w-8 shrink-0 place-items-center rounded-lg border border-dashed border-border transition-colors duration-150 group-hover/add:border-solid group-hover/add:border-muted-foreground max-md:w-10 motion-reduce:transition-none"
      ><Icon icon="plus" size={14} /></span
    ><span class="relative z-[1] flex min-w-0 flex-1 flex-col"
      ><span class="min-w-0 truncate text-[12.5px] leading-4 font-medium"
        >{t("Fixar um link")}</span
      ><span class="min-w-0 truncate text-xs leading-4 text-muted-foreground"
        >{t("Fica aqui no topo da sala")}</span
      ></span
    >
  </button>

  <!-- A link to pin: the app's Dialog (Gimenes #8699), modal, so a paste in it stays in it (the composer's paste
       guard skips while a dialog is open). -->
  {#if $pinState.adding}<Dialog
      open
      onOpenChange={(next) => {
        if (!next && $pinState.adding) void close();
      }}
    >
      <DialogContent
        class="font-sans text-sm text-foreground"
        closeLabel={t("Fechar")}
        data-pin-dialog
      >
        <DialogHeader>
          <DialogTitle class="font-sans">{t("Fixar um link")}</DialogTitle>
        </DialogHeader>
        <form
          class="space-y-3"
          data-pin-form
          onsubmit={submit}
          aria-label={t("Fixar um link")}
        >
          <div class="space-y-1.5">
            <Label for={fieldId}>{t("Link pra fixar")}</Label>
            <Input
              id={fieldId}
              name="url"
              bind:ref={urlInput}
              value={$pinState.draft.url}
              onkeydown={escape}
              oninput={(event) =>
                updateDraft({ url: event.currentTarget.value })}
              required
              maxlength={2000}
              autocomplete="url"
              placeholder={t("Cole um link (site, repo, painel…)")}
              disabled={!live}
              aria-invalid={$pinState.issue?.kind === "invalid-link" ||
                undefined}
            />
          </div>
          <div class="space-y-1.5">
            <Label for={`${fieldId}-title`}>{t("Nome (opcional)")}</Label>
            <Input
              id={`${fieldId}-title`}
              name="title"
              value={$pinState.draft.title}
              onkeydown={escape}
              oninput={(event) =>
                updateDraft({ title: event.currentTarget.value })}
              maxlength={80}
              disabled={!live}
            />
          </div>
          <div class="flex flex-wrap justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!live}
              onclick={close}
              onkeydown={escape}>{t("Cancelar")}</Button
            >
            <Button
              type="submit"
              size="sm"
              disabled={!live || !!$pinState.pending}
              onkeydown={escape}>{t("Fixar")}</Button
            >
          </div>
        </form>
      </DialogContent>
    </Dialog>{/if}

  {#if $pinState.pending}
    <p
      role="status"
      class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
    >
      {t("Aguardando confirmação…")}
    </p>
  {/if}
  {#if $pinState.issue?.kind === "already-pinned"}
    <p
      role="status"
      class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
    >
      {issueTitle($pinState.issue)}
    </p>
  {:else if $pinState.issue}<ErrorState
      compact
      title={issueTitle($pinState.issue)}
    />{/if}
  {#if $pinState.fileIssue}<ErrorState
      compact
      title={issueTitle({ kind: $pinState.fileIssue })}
    />{/if}
  {#if unknownFiles && ($pinState.filesPending || $pinState.fileIssue)}
    <Button variant="ghost" size="sm" disabled={!live} onclick={retryFiles}
      >{t("Tentar carregar novamente")}</Button
    >
  {/if}

  {#if copyResult === "copied"}
    <p
      role="status"
      class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
      data-pin-copy="copied"
    >
      {t("Link copiado")}
    </p>
  {:else if copyResult === "failed"}
    <p
      role="alert"
      class="m-0 px-2 font-sans text-xs leading-5 text-destructive"
      data-pin-copy="failed"
    >
      {t("Não consegui copiar o link.")}
    </p>
  {/if}
  {#if rows.length}
    <span id={hintId} class="sr-only">{t("Shift+F10 abre mais ações")}</span>
    <ul class="m-0 flex list-none flex-col p-0">
      {#each rows as { pin, target } (pin.id)}
        {@const selected =
          target.kind === "app" && samePinApp(target.app, $openApp)}
        <li
          class={cn(
            // InboxRow's highlight: a rounded inset behind the row, never a full-width band.
            "relative flex min-w-0 items-center pointer-coarse:select-none [-webkit-touch-callout:none] before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:transition-colors before:duration-150 before:content-[''] hover:before:bg-sidebar-accent/70 focus-within:before:bg-sidebar-accent",
            selected &&
              "text-sidebar-accent-foreground before:bg-sidebar-accent",
            menuPin === pin.id && "before:bg-sidebar-accent",
          )}
          data-pin-id={pin.id}
          data-pin-kind={target.kind === "file-unloaded" ? "file" : target.kind}
          data-pin-opens={target.kind === "link"
            ? "tab"
            : target.kind === "unavailable"
              ? undefined
              : "inline"}
          data-selected={selected || undefined}
          onclickcapture={swallowLongPressClick}
        >
          <ContextMenu.Root
            bind:open={
              () => menuPin === pin.id,
              (open) => {
                if (open) menuPin = pin.id;
                else if (menuPin === pin.id) menuPin = null;
              }
            }
          >
            <ContextMenu.Trigger disabled={!live}>
              {#snippet child({ props })}
                {@const trigger = rowTrigger(
                  props,
                  pin.id,
                  target.kind === "unavailable",
                )}
                {#if target.kind === "link"}
                  <a
                    {...trigger}
                    href={target.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onclick={(event) => {
                      if (!interactive()) event.preventDefault();
                    }}
                    class={rowClass}
                  >
                    <span
                      class={kindClass}
                      data-pin-icon={target.github ? "github" : "globe"}
                      ><Icon
                        icon={target.github ? "git-branch-01" : "globe-02"}
                        size={18}
                        class="text-muted-foreground"
                      /></span
                    >{@render text(target.label, target.detail)}<Icon
                      icon="link-external-01"
                      class={markerClass}
                    /><span class="sr-only">{t("abre em nova aba")}</span>
                  </a>
                {:else if target.kind === "live"}
                  <Button
                    {...trigger}
                    variant="ghost"
                    class={cn(
                      rowClass,
                      "justify-start font-normal hover:bg-transparent",
                    )}
                    disabled={!live}
                    aria-pressed={liveOpen === pin.id}
                    onclick={(event) => {
                      if (!event.defaultPrevented) activate(pin.id);
                    }}
                  >
                    <span
                      class={cn(kindClass, "bg-warning/15")}
                      data-pin-icon="live"
                      ><Icon
                        icon="globe-02"
                        size={16}
                        class="text-warning"
                      /></span
                    >{@render text(
                      target.label,
                      t("Ao vivo · {host}", { host: target.host }),
                    )}<Icon icon="chevron-right" class={markerClass} />
                  </Button>
                {:else if target.kind === "file" || target.kind === "app" || target.kind === "file-unloaded"}
                  <Button
                    {...trigger}
                    variant="ghost"
                    class={cn(
                      rowClass,
                      "justify-start font-normal hover:bg-transparent",
                    )}
                    disabled={!live}
                    aria-current={selected ? "true" : undefined}
                    onclick={(event) => {
                      if (!event.defaultPrevented) activate(pin.id);
                    }}
                  >
                    {#if target.kind === "app"}<span
                        class={kindClass}
                        data-pin-icon="tile"
                        aria-hidden="true"
                        ><Avatar
                          subject={{ kind: "room", title: target.label }}
                          size="2xs"
                          class="size-full rounded-lg"
                        /></span
                      >{:else}<span class={kindClass} data-pin-icon="file"
                        ><Icon
                          icon="file-02"
                          size={16}
                          class="text-muted-foreground"
                        /></span
                      >{/if}{@render text(
                      target.label,
                      target.kind === "file-unloaded"
                        ? t(
                            $pinState.filesPending
                              ? "Carregando arquivo…"
                              : "Carregar arquivo",
                          )
                        : target.kind === "app"
                          ? t("App")
                          : target.detail,
                    )}<Icon icon="chevron-right" class={markerClass} />
                  </Button>
                {:else}
                  <!-- Focusable so the keyboard can reach its menu (the only way to unpin it). -->
                  <div
                    {...trigger}
                    class={cn(rowClass, "text-muted-foreground")}
                  >
                    <span class={kindClass}
                      ><Icon icon="alert-triangle" size={16} /></span
                    >{@render text(target.label, t(target.reason))}
                  </div>
                {/if}
              {/snippet}
            </ContextMenu.Trigger>
            <ContextMenu.Portal>
              <ContextMenu.Content
                id={menuId(pin.id)}
                data-pin-menu={pin.id}
                aria-label={t("Ações de {name}", { name: target.label })}
                collisionPadding={8}
                onOpenAutoFocus={(event) => focusFirstItem(event, pin.id)}
                onInteractOutside={dismissedByRow}
                class={cn(
                  studioType,
                  "z-50 m-0 box-border min-w-44 max-w-[calc(100vw-16px)] rounded-lg border border-solid border-border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none",
                )}
              >
                {#if target.kind === "link"}
                  {@const href = target.href}
                  <ContextMenu.Item
                    class={menuItemClass}
                    onSelect={() => openInNewTab(href)}
                    >{t("Abrir em nova aba")}</ContextMenu.Item
                  >
                  <ContextMenu.Item
                    class={menuItemClass}
                    onSelect={() => copyLink(href)}
                    >{t("Copiar link")}</ContextMenu.Item
                  >
                {:else if target.kind !== "unavailable"}
                  <ContextMenu.Item
                    class={menuItemClass}
                    onSelect={() => activate(pin.id)}
                    >{t("Abrir")}</ContextMenu.Item
                  >
                {/if}
                {#if target.kind !== "unavailable"}
                  <ContextMenu.Separator class="-mx-1 my-1 h-px bg-border" />
                {/if}
                <ContextMenu.Item
                  class={cn(
                    menuItemClass,
                    "text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive",
                  )}
                  data-pin-unpin
                  disabled={!!$pinState.pending}
                  onSelect={() => remove(pin.id)}
                  >{t("Desafixar")}</ContextMenu.Item
                >
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </ContextMenu.Root>
        </li>
      {/each}
    </ul>
  {/if}
</section>
{#if liveTarget}<LiveFrame
    href={liveTarget.href}
    host={liveTarget.host}
    by={room.names?.[liveTarget.author] ??
      liveTarget.author.split("@")[0] ??
      ""}
    onclose={() => (liveOpen = null)}
    {t}
  />{/if}
