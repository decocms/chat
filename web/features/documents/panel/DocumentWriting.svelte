<script lang="ts" module>
  /** What the live connection says: the words for each state. */
  const SAYS = {
    pending: [
      "Alterações enviadas ou guardadas localmente; confirmação pendente.",
      "Changes sent or queued locally; confirmation is pending.",
    ],
    synced: [
      "Conexão ao vivo sincronizada. A gravação no servidor é assíncrona.",
      "Live connection synchronized. Server persistence is asynchronous.",
    ],
    fallback: ["Edição em texto simples", "Plain-text fallback"],
    connecting: [
      "Conectando; mantenha a página aberta para suas edições locais.",
      "Connecting or reconnecting; keep this page open for local edits.",
    ],
  } as const;
  function stateOf(view: DocumentView): keyof typeof SAYS {
    if (view.fallbackPending) return "pending";
    if (view.status === "connected" && view.synced) return "synced";
    return view.status === "fallback" ? "fallback" : "connecting";
  }
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Textarea from "../../../lib/studio/Textarea.svelte";
  import type { DocumentSession, DocumentView } from "../session";
  import { connected, whenConnected } from "./connected";
  /** Around the live editor: the plain editor that takes its place when there is no live connection, how the saving
   *  goes, and a doc that did not load. */
  let {
    owner,
    view,
    editable,
    t,
    en,
  }: {
    owner: DocumentSession;
    view: DocumentView;
    editable: boolean;
    t: (key: string) => string;
    en: boolean;
  } = $props();
  const retry = whenConnected(() => owner.retry());
  const write = (event: Event & { currentTarget: HTMLTextAreaElement }) => {
    if (connected(event)) owner.input(event.currentTarget.value);
  };
  const status = () => SAYS[stateOf(view)][en ? 1 : 0];
</script>

{#if view.mode === "edit" && view.status === "fallback"}<div
    class="flex min-h-0 flex-1 flex-col p-3"
  >
    <p role="status" class="my-2 text-sm text-muted-foreground">
      {t("Edição ao vivo indisponível.")}
    </p>
    <Textarea
      aria-label={en ? "Document editor" : "Editor do documento"}
      value={view.text}
      disabled={!editable}
      class="min-h-64 flex-1 resize-none p-4 font-mono text-base leading-6"
      oninput={write}
    /><Button variant="outline" size="sm" onclick={retry}
      >{t("Tentar de novo")}</Button
    >
  </div>{/if}
{#if view.mode === "edit"}<p
    role="status"
    aria-live="polite"
    class="m-0 border-t border-border px-3 py-2 text-xs text-muted-foreground"
  >
    {status()}
  </p>{/if}
{#if view.error && view.status !== "fallback"}<p
    role="alert"
    class="m-0 p-3 text-sm text-destructive-text"
  >
    {t("Não deu para carregar o documento.")}<Button
      variant="outline"
      size="sm"
      onclick={retry}>{t("Tentar de novo")}</Button
    >
  </p>{/if}
