<script lang="ts">
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import {
    sandboxText,
    terminalPhaseKey,
    type SandboxCopyKey,
    type SandboxLocale,
  } from "./copy";
  import { watchFocusIntent } from "./focusIntent";
  import TerminalKeys from "./TerminalKeys.svelte";
  import { mountTerminalRenderer } from "./terminalRenderer";
  import type { TerminalSession, TerminalState } from "./terminalSession";

  /** One opening of the terminal (`ticket`): its state, its screen and its extra keys. */
  let {
    owner,
    view,
    ticket,
    lang,
  }: {
    owner: TerminalSession;
    view: TerminalState;
    ticket: number;
    lang: SandboxLocale;
  } = $props();
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
  let focusTarget: HTMLElement | null = null;
  function mount(node: HTMLElement, ticket: number) {
    focusTarget = node;
    const focus = watchFocusIntent(node);
    void owner.mount(
      (callbacks, signal) => mountTerminalRenderer(node, callbacks, signal),
      ticket,
      focus.allowed,
    );
    return {
      destroy() {
        focus.stop();
        if (focusTarget === node) focusTarget = null;
        if (owner.current(ticket)) owner.close(ticket);
      },
    };
  }
  const change = (open: boolean) => {
    if (!open) owner.close(ticket);
  };
  const focusScreen = (event: Event) => {
    const target = owner.current(ticket)
      ? (focusTarget?.querySelector<HTMLTextAreaElement>("textarea") ??
        focusTarget)
      : null;
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };
  const giveFocusBack = (event: Event) => {
    const target = owner.returnFocus(ticket);
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  };
</script>

<Dialog open={view.open} onOpenChange={change}>
  <DialogContent
    closeLabel={text("close")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
    onOpenAutoFocus={focusScreen}
    onCloseAutoFocus={giveFocusBack}
    class="inset-2 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col gap-4 overflow-auto font-sans text-sm text-foreground md:max-w-none"
  >
    <DialogHeader class="pr-8">
      <DialogTitle class="font-sans"
        >{`${text("terminal")} · ${view.name ?? text("unnamed")}`}</DialogTitle
      >
      <DialogDescription>{text("terminalHelp")}</DialogDescription>
    </DialogHeader>
    <p role="status" class="m-0 text-sm text-muted-foreground">
      {text(terminalPhaseKey(view.phase))}
    </p>
    <div
      tabindex="-1"
      data-terminal-renderer
      data-terminal-phase={view.phase}
      data-terminal-font={view.semantic?.fontFamily}
      data-terminal-font-size={view.semantic?.fontSize}
      data-terminal-background={view.semantic?.theme.background}
      data-terminal-foreground={view.semantic?.theme.foreground}
      data-terminal-selection={view.semantic?.theme.selectionBackground}
      use:mount={ticket}
      class="min-h-64 flex-1 overflow-hidden bg-background font-mono text-sm text-foreground selection:bg-primary/30"
    ></div>
    <TerminalKeys {owner} {ticket} disabled={view.phase !== "connected"} />
  </DialogContent>
</Dialog>
