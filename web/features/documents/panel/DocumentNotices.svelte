<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { DocumentSession, DocumentView } from "../session";
  import type { DocumentProps } from "../types";
  import { whenConnected } from "./connected";
  import OrphanedDraft from "./OrphanedDraft.svelte";
  import { createRetained } from "./retained.svelte";
  import UnsavedText from "./UnsavedText.svelte";
  /** Above the doc: text that was kept because it was not saved, and what is happening to the reading. */
  let {
    owner,
    view,
    props,
    editable,
  }: {
    owner: DocumentSession;
    view: DocumentView;
    props: DocumentProps;
    editable: boolean;
  } = $props();
  const en = $derived(props.lang === "en");
  const t = (key: string) => props.taskProps.vb.t(key);
  const retained = createRetained(() => ({
    owner,
    view,
    words: {
      copied: en ? "Copied" : "Copiado",
      failed: t("Não deu para copiar. Selecione o texto."),
    },
  }));
  const reading = () => (en ? "Loading document…" : "Carregando documento…");
  const checking = () =>
    en ? "Checking document access…" : "Verificando acesso ao documento…";
  const authorize = whenConnected(() => props.onAuthorize());
</script>

{#if view.orphaned.length}<aside
    role="status"
    class="space-y-2 border-b border-border bg-muted p-3"
  >
    <p class="m-0 text-sm">
      {t("Estas edições são de threads que não existem mais.")}
    </p>
    {#each view.orphaned as draft (draft.epicId)}<OrphanedDraft
        {owner}
        {draft}
        {retained}
        {en}
      />{/each}{#if retained.notice}<p aria-live="polite" class="m-0 text-xs">
        {retained.notice}
      </p>{/if}
  </aside>{/if}
{#if view.readPending}<p
    role="status"
    class="m-0 p-3 text-sm text-muted-foreground"
  >
    {reading()}
  </p>{/if}
{#if view.fallbackUnconfirmed}<p
    role="alert"
    class="m-0 p-3 text-sm text-destructive-text"
  >
    {t("Edição não salva. Seu texto está guardado.")}
  </p>{/if}
{#if view.recovery !== null}<UnsavedText
    {owner}
    {view}
    {editable}
    {retained}
    {t}
    {en}
  />{/if}
{#if view.denied}<p role="alert" class="m-0 p-3 text-sm text-destructive-text">
    {view.checkingAccess ? checking() : t("Sem acesso ao documento.")}<Button
      variant="outline"
      size="sm"
      onclick={authorize}>{t("Tentar de novo")}</Button
    >
  </p>{/if}
