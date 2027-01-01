<script lang="ts">
  import type { Suggestion } from "../../../../shared/room";
  import Button from "../../../lib/studio/Button.svelte";
  import MutationStatus from "../MutationStatus.svelte";
  import type { SuggestionPreviewProps } from "../types";
  import SuggestedTasks from "./SuggestedTasks.svelte";
  /** A thread that chat suggests: why, its tasks, and the two answers. */
  let {
    suggestion,
    busy,
    owner,
    vb,
    answer,
  }: Pick<SuggestionPreviewProps, "owner" | "vb"> & {
    suggestion: Suggestion;
    /** Answered already. */
    busy: boolean;
    answer: (accept: boolean) => void;
  } = $props();
  type Press = MouseEvent & { currentTarget: EventTarget & Element };
  const accept = (event: Press) => {
    if (event.currentTarget.isConnected) answer(true);
  };
  const dismiss = (event: Press) => {
    if (event.currentTarget.isConnected) answer(false);
  };
</script>

<article
  data-suggestion-preview
  class="mx-auto w-full max-w-2xl space-y-4 p-6 font-sans text-sm leading-6 text-foreground"
>
  <p class="m-0 text-xs text-muted-foreground">
    ✦ {vb.t("O chat sugere uma thread")}
  </p>
  <h3 class="m-0 text-base leading-6 font-semibold">
    {suggestion.title}
  </h3>
  <p class="m-0">
    {suggestion.why ||
      vb.t(
        "Ele viu isso na conversa e acha que vale virar uma thread, com as tarefas abaixo.",
      )}
  </p>
  <SuggestedTasks tasks={suggestion.tasks} title={vb.t("Tarefas propostas")} />
  <div class="flex flex-wrap gap-2">
    <Button disabled={busy} onclick={accept}
      >{vb.t("Pedir pro meu agent")}</Button
    ><Button variant="ghost" disabled={busy} onclick={dismiss}
      >{vb.t("Descartar")}</Button
    >
  </div>
  <p class="m-0 text-muted-foreground">
    {vb.t(
      "Vira um pedido seu na sala: seu agent confere se ainda faz sentido, ajusta o doc e as tarefas e cria a thread.",
    )}
  </p>
  <MutationStatus {owner} t={vb.t} />
</article>
