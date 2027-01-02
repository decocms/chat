<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppQuestion } from "../consent";
  import type { AppsProps } from "../types";
  import type { AppFrameView } from "./appFrame.svelte";
  /** What the app wants to do as the person. The frame draws a new one for each question: a button answers only the
   *  question that it was drawn with. */
  let {
    app,
    question,
    t,
  }: { app: AppFrameView; question: AppQuestion; t: AppsProps["t"] } = $props();
  const intent = untrack(() => question);
  const answer = (yes: boolean) => (event: Event) => {
    if (app.pressed(event)) app.choose(intent, yes);
  };
  const refuse = answer(false),
    allow = answer(true);
  const wants = () =>
    t("Este app quer {what}, como você:", { what: intent.what });
</script>

<section
  aria-label={t("Permissão do app")}
  class="space-y-2 rounded-control border border-border bg-card p-3"
  aria-live="polite"
>
  <p class="text-sm">{wants()}</p>
  <blockquote
    class="m-0 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-xs"
  >
    {intent.detail}
  </blockquote>
  {#if intent.cut}<p class="text-xs text-muted-foreground">
      {t("O texto foi cortado. Só o começo aparece aqui.")}
    </p>{/if}
  <div class="flex gap-2">
    <Button variant="outline" onclick={refuse}>{t("Cancelar")}</Button><Button
      onclick={allow}>{t("Permitir")}</Button
    >
  </div>
</section>
