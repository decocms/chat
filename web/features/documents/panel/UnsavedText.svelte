<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type {
    DocumentSession,
    DocumentView,
    RecoveryToken,
  } from "../session";
  import { connected } from "./connected";
  import type { Retained } from "./retained.svelte";
  /** Text of this doc that was not saved: read it, use it, discard it or copy it. */
  let {
    owner,
    view,
    editable,
    retained,
    t,
    en,
  }: {
    owner: DocumentSession;
    view: DocumentView;
    editable: boolean;
    retained: Retained;
    t: (key: string) => string;
    en: boolean;
  } = $props();
  // `view` has the text; the session has its token. Read again at each change of the view.
  const tokenOf = (shown: DocumentView) =>
    shown.recovery === null ? null : owner.recoveryToken();
  const token = $derived(tokenOf(view));
  const canRestore = () =>
    view.mode === "edit" &&
    editable &&
    (view.status === "fallback" ||
      (view.status === "connected" && view.synced));
  /** The text that the pressed button was drawn for. */
  const tokenFrom = (event: Event): RecoveryToken | null => {
    const { documentRecoveryKey: key, documentRecoveryRevision } =
      connected(event)?.dataset ?? {};
    const revision = Number(documentRecoveryRevision);
    return key && Number.isSafeInteger(revision) ? { key, revision } : null;
  };
  const restore = (event: Event) => {
    if (connected(event)) owner.restore(tokenFrom(event));
  };
  const discard = (event: Event) => {
    if (connected(event)) owner.dismissRecovery(tokenFrom(event));
  };
  const copy = (event: Event) => {
    if (connected(event)) void retained.copyRecovery(tokenFrom(event));
  };
</script>

<aside role="status" class="space-y-2 border-b border-border bg-muted p-3">
  <p class="m-0 text-sm">
    {t("Há uma edição não salva.")}
  </p>
  <details>
    <summary class="cursor-pointer text-sm"
      >{en ? "Review retained text" : "Revisar texto guardado"}</summary
    >
    <pre
      class="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">{view.recovery}</pre>
  </details>
  <div class="flex gap-2">
    <Button
      data-document-recovery-key={token?.key}
      data-document-recovery-revision={token?.revision}
      size="sm"
      disabled={!canRestore()}
      onclick={restore}
      >{en ? "Use retained text" : "Usar texto guardado"}</Button
    ><Button
      variant="outline"
      size="sm"
      data-document-recovery-key={token?.key}
      data-document-recovery-revision={token?.revision}
      onclick={discard}
      >{en ? "Discard retained text" : "Descartar texto guardado"}</Button
    >
    <Button
      size="sm"
      variant="outline"
      data-document-recovery-key={token?.key}
      data-document-recovery-revision={token?.revision}
      onclick={copy}
      >{en ? "Copy retained text" : "Copiar texto guardado"}</Button
    >
  </div>
  {#if retained.notice}<p role="status" class="m-0 text-xs">
      {retained.notice}
    </p>{/if}
</aside>
