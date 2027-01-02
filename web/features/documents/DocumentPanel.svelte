<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { paneFocus } from "../room-layout/focus";
  import { docDecisionsOpen } from "./decisionsInDoc";
  import DocumentPreview from "./DocumentPreview.svelte";
  import DocumentBar from "./panel/DocumentBar.svelte";
  import DocumentNotices from "./panel/DocumentNotices.svelte";
  import DocumentWriting from "./panel/DocumentWriting.svelte";
  import type { DocumentSession } from "./session";
  import type { DocumentProps } from "./types";
  import { docVersionOpen } from "./versions";
  import OpenVersion from "./versions/OpenVersion.svelte";
  let {
    owner,
    props,
    decisions,
  }: {
    owner: DocumentSession;
    props: DocumentProps;
    /** The room's decision log, drawn in place of the doc while the doc bar's ⋯ has it open (chat-desktop #156). */
    decisions?: Snippet;
  } = $props();
  const ownerState = untrack(() => owner.state);
  const view = $derived(ownerState.current);
  const t = (key: string) => props.taskProps.vb.t(key);
  // Primitive, so what follows it runs when the doc changes, not on each store update.
  const epic = $derived(view.target?.epicId ?? null);
  const docKey = () =>
    JSON.stringify([props.room.me, props.room.id, view.target?.epicId]);
  // The decision log in place of the doc (the doc bar's ⋯); only when the host gave it.
  const decisionsShown = $derived(decisions ? docDecisionsOpen.current : null);
  const editable = () =>
    !view.denied && props.room.members.includes(props.room.me);
  const collapse = () => paneFocus.set(false);
  // Expand ends with the doc: Esc, or leaving the pane.
  $effect(() => collapse);
  const escape = (event: KeyboardEvent) => {
    if (
      event.key === "Escape" &&
      paneFocus.current &&
      !event.defaultPrevented
    ) {
      // Handled: the same Esc must not also close what is under it (the Home's list closes its room on Esc).
      event.preventDefault();
      collapse();
    }
  };
  const editor = (node: HTMLElement) => ({ destroy: owner.attach(node) });
</script>

<svelte:window onkeydown={escape} />

<section
  data-document
  hidden={props.pane !== "doc"}
  class="group/document min-h-0 min-w-0 flex-1 flex-col bg-background font-sans text-foreground [&:not([hidden])]:flex"
>
  <DocumentBar
    {owner}
    {view}
    {props}
    editable={editable()}
    decisions={decisionsShown}
  />
  {#if decisionsShown}<div
      data-document-decisions-view
      class="min-h-0 flex-1 overflow-auto"
    >
      {@render decisions?.()}
    </div>{/if}
  <!-- The doc stays mounted (its editor too) while the decision log is on screen. -->
  <div hidden={decisionsShown === true} class="[&:not([hidden])]:contents">
    <DocumentNotices {owner} {view} {props} editable={editable()} />
    {#if !view.denied && view.mode === "preview"}<OpenVersion
        {owner}
        {props}
        {epic}
      />{/if}
    {#if !view.denied}<div
        hidden={view.mode !== "preview" || !!docVersionOpen.current}
        class="min-h-0 flex-1 flex-col [&:not([hidden])]:flex"
      >
        {#key docKey()}<DocumentPreview
            {owner}
            text={view.text}
            {epic}
            {props}
          />{/key}
      </div>{/if}
    <div
      hidden={view.denied || view.mode !== "edit" || view.status === "fallback"}
      use:editor
      data-document-editor
      class="min-h-0 flex-1 overflow-auto [&:not([hidden])]:flex [&_.cm-editor]:min-w-0 [&_.cm-editor]:flex-1 [&_.cm-editor]:bg-transparent [&_.cm-scroller]:overflow-auto [&_.cm-scroller]:p-4 [&_.cm-scroller]:font-mono [&_.cm-scroller]:text-base [&_.cm-scroller]:leading-6 [&_.cm-content]:caret-foreground [&_.cm-cursor]:border-l-2 [&_.cm-cursor]:border-foreground [&_.cm-dropCursor]:border-foreground [&_.cm-selectionBackground]:bg-accent! [&_.cm-ySelectionInfo]:rounded-sm [&_.cm-ySelectionInfo]:px-1 [&_.cm-ySelectionInfo]:font-sans! [&_.cm-ySelectionInfo]:text-xs! [&_.cm-ySelectionInfo]:font-medium! [&_.cm-ySelectionInfo]:leading-4!"
    ></div>
    {#if !view.denied}<DocumentWriting
        {owner}
        {view}
        editable={editable()}
        {t}
        en={props.lang === "en"}
      />{/if}
  </div>
</section>
