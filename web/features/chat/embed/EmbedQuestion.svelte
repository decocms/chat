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
  /** The next question of an app comes where the one before was. The second tap of a double tap, or an Enter that is
   *  held, must not allow what nobody read: "Permitir" waits a moment, and looks the same. "Cancelar" does not wait. */
  const READ_MS = 500;
  const came = performance.now();
  const unread = (event: MouseEvent) => event.timeStamp - came < READ_MS;
  function unheld(event: KeyboardEvent) {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  }
  const title = () =>
    vb.t("Este app quer {what}, como você:", { what: shown.what });
  function allow(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected && !unread(event)) choose(shown, true);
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
    <Button size="sm" onkeydown={unheld} onclick={allow}
      >{vb.t("Permitir")}</Button
    ><Button size="sm" variant="outline" onclick={refuse}
      >{vb.t("Cancelar")}</Button
    >
  </div>
</div>
