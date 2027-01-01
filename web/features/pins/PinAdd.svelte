<script lang="ts">
  import { tick } from "svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import PinForm from "./PinForm.svelte";
  import {
    closePinDraft,
    openPinDraft,
    updatePinDraft,
    type PinDraft,
    type PinsSession,
    type PinsState,
  } from "./session";
  import type { Translate } from "../../lib/translate";

  /** "Fixar um link": the row after the pins, and the dialog with its form. */
  let {
    session,
    view,
    live,
    interactive,
    onsave,
    addButton = $bindable(null),
    t,
  }: {
    session: PinsSession;
    view: PinsState;
    live: boolean;
    interactive: () => boolean;
    onsave: () => void;
    addButton?: HTMLButtonElement | null;
    t: Translate;
  } = $props();
  let urlInput = $state.raw<HTMLInputElement | null>(null);
  function edit(patch: Partial<PinDraft>) {
    if (interactive()) updatePinDraft(session, patch);
  }
  /** Changes the draft, then focuses, unless the list or its session changed meanwhile. */
  async function change(
    apply: (session: PinsSession) => void,
    focus: () => HTMLElement | null,
  ) {
    if (!interactive()) return;
    const current = session;
    apply(current);
    await tick();
    if (interactive() && session === current && focus()?.isConnected)
      focus()?.focus();
  }
  const open = () => change(openPinDraft, () => urlInput);
  const close = () => change(closePinDraft, () => addButton);
  const openChange = (next: boolean) => {
    if (!next && view.adding) void close();
  };
  function escape(event: KeyboardEvent) {
    if (!interactive() || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    void close();
  }
</script>

<!-- A link to pin: the app's Dialog (Gimenes #8699), modal, so a paste in it stays in it (the composer's paste
     guard skips while a dialog is open). -->
{#if view.adding}<Dialog open onOpenChange={openChange}>
    <DialogContent
      class="font-sans text-sm text-foreground"
      closeLabel={t("Fechar")}
      data-pin-dialog
    >
      <DialogHeader>
        <DialogTitle class="font-sans">{t("Fixar um link")}</DialogTitle>
      </DialogHeader>
      <PinForm
        {view}
        fieldId={`pin-url-${session.roomId}`}
        {live}
        onedit={edit}
        {onsave}
        onclose={close}
        onescape={escape}
        bind:urlInput
        {t}
      />
    </DialogContent>
  </Dialog>{/if}
<!-- The compact add row after the pins (the "Fixados" block's last row, Pamela's mock m12119; before, Gimenes' B on
     top), its dashed tile in the pin icon's column (24px tall) so its text lines up with the pin titles above. -->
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
