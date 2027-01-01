<script lang="ts">
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppQuestion } from "../../apps/consent";
  /** What an app in a message asks to do as you. Mount it once for each question (`{#key question}`): its buttons
   *  answer only the question that they show. */
  let {
    question,
    choose,
    vb,
  }: {
    question: AppQuestion;
    choose: (question: AppQuestion, answer: boolean) => void;
    vb: ChatBridge;
  } = $props();
  const shown = untrack(() => question);
  const title = () =>
    vb.t("Este app quer {what}, como você:", { what: shown.what });
  function allow(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected) choose(shown, true);
  }
  function refuse(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected) choose(shown, false);
  }
</script>

<div
  role="group"
  aria-label={vb.t("Confirmar")}
  class="space-y-3 rounded-surface border border-border bg-card p-3"
>
  <p class="m-0">{title()}</p>
  <q class="block break-words text-xs text-muted-foreground">{shown.detail}</q>
  {#if shown.cut}<p class="m-0 text-xs text-muted-foreground">
      {vb.t("O texto foi cortado. Só o começo aparece aqui.")}
    </p>{/if}
  <div class="flex flex-wrap gap-2">
    <Button size="sm" onclick={allow}>{vb.t("Permitir")}</Button><Button
      size="sm"
      variant="outline"
      onclick={refuse}>{vb.t("Cancelar")}</Button
    >
  </div>
</div>
