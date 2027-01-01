<script lang="ts">
  import type { Message } from "../../../../shared/room";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Translate } from "../../../lib/translate";
  import { optionLabel, tabName } from "./rows";
  import type { AskSlider } from "./slider.svelte";
  /** "Revisar": every answer before "Enviar tudo". A press on one goes back to its question. */
  let {
    slider,
    asks,
    sending,
    t,
  }: {
    slider: AskSlider;
    asks: readonly Message[];
    sending: boolean;
    t: Translate;
  } = $props();
  const answers = $derived(slider.answers);
  const show = (ask: Message) => () => slider.go(ask.id);
</script>

<div data-ask-review class="flex min-w-0 flex-col gap-2">
  <p class="m-0 font-medium">{t("Revise suas respostas")}</p>
  <ol class="m-0 flex list-none flex-col gap-1 p-0">
    {#each asks as ask (ask.id)}{@const answer = answers.of(ask)}
      <li>
        <button
          type="button"
          data-ask-review-item={ask.id}
          class="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-background px-3 py-2 text-left font-sans text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onclick={show(ask)}
          ><span class="shrink-0 text-muted-foreground">{tabName(ask, t)}</span
          ><span
            class={cn(
              "min-w-0 flex-1 truncate text-right",
              answer !== undefined
                ? "font-medium"
                : "italic text-muted-foreground",
            )}
            >{answer !== undefined
              ? optionLabel(answer, t)
              : t("sem resposta")}</span
          ><Icon icon="pencil-01" size={14} /></button
        >
      </li>{/each}
  </ol>
  <div class="flex flex-wrap items-center justify-end gap-2">
    {#if !answers.all}<small class="mr-auto text-muted-foreground"
        >{t("Só as respondidas vão agora.")}</small
      >{/if}<Button
      size="sm"
      data-ask-send-all
      disabled={!answers.some || sending}
      aria-busy={sending || undefined}
      onclick={answers.sendAll}
      >{#if sending}<Spinner size="sm" />{/if}{t("Enviar tudo")}</Button
    >
  </div>
</div>
