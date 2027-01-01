<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { docDecisionsOpen } from "../decisionsInDoc";
  import type { DocumentSession, DocumentView } from "../session";
  import type { DocumentProps } from "../types";
  import VersionSelect from "../versions/VersionSelect.svelte";
  import { whenConnected } from "./connected";
  import { createDocumentCopy } from "./copyDocument.svelte";
  import CopyDocument from "./CopyDocument.svelte";
  import DocumentMenu from "./DocumentMenu.svelte";
  import { documentName } from "./name";
  /** The doc's title bar: its name, version, copy, edit and ⋯. Expand is in the panel column's header (SidePanelHeader),
   *  one for the Doc (Valls, mock 6-coluna-ref). */
  let {
    owner,
    view,
    props,
    editable,
    decisions,
  }: {
    owner: DocumentSession;
    view: DocumentView;
    props: DocumentProps;
    editable: boolean;
    /** Whether the decision log is in the doc's place; null when the host has none. */
    decisions: boolean | null;
  } = $props();
  const t = (key: string) => props.taskProps.vb.t(key);
  const epic = () => view.target?.epicId ?? null;
  const name = $derived(documentName(props.room, epic()));
  const copy = createDocumentCopy(() => view.text);
  const editing = $derived(view.mode === "edit");
  const inThread = () => props.room.epics.some(({ id }) => id === props.thread);
  const scope = () => (epic() ? "thread" : "room");
  const showScope = (next: string) => owner.chooseRoom(next === "room");
  const back = whenConnected(() => docDecisionsOpen.set(false));
  const toggleEdit = whenConnected(() =>
    owner.mode(editing ? "preview" : "edit"),
  );
</script>

<header
  data-document-bar
  class={[
    "flex h-12 shrink-0 items-center gap-0.5 border-b border-border pr-2",
    decisions ? "pl-2" : "pl-4",
  ]}
>
  {#if decisions}<IconButton
      label={t("Voltar pro doc")}
      tooltipSide="bottom"
      size="icon"
      class="text-muted-foreground hover:text-foreground"
      data-document-decisions-back
      onclick={back}><Icon icon="arrow-left" size={18} /></IconButton
    >{/if}
  <h2
    class="m-0 min-w-0 flex-1 truncate font-sans text-sm font-semibold tracking-normal"
    title={name}
  >
    {name}
  </h2>
  {#if !decisions && !view.denied}
    {#if view.mode === "preview"}<VersionSelect {props} epic={epic()} />{/if}
    {#if view.text.trim()}<CopyDocument {copy} {t} />{/if}
    <IconButton
      label={editing ? t("Pronto") : t("Editar")}
      tooltipSide="bottom"
      size="icon"
      class={editing
        ? "bg-accent text-foreground"
        : "text-muted-foreground hover:text-foreground"}
      disabled={!editable}
      aria-pressed={editing}
      data-document-edit
      onclick={toggleEdit}><Icon icon="pencil-01" size={18} /></IconButton
    >
  {/if}
  {#if inThread() || decisions !== null}<DocumentMenu
      scope={inThread() ? scope() : null}
      {decisions}
      onscope={showScope}
      {t}
    />{/if}
</header>
