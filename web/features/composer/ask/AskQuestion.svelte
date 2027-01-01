<script lang="ts">
  import type { Message } from "../../../../shared/room";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { AskCardProps } from "../AskCard.svelte";
  import { askTitle, askView } from "../asks";
  import AskBody from "./AskBody.svelte";
  import AskOption from "./AskOption.svelte";
  import type { AskSlider } from "./slider.svelte";
  /** The question on screen: what it asks, its options, and the keys that work. */
  const props: Pick<AskCardProps, "room" | "vb" | "navigate" | "sending"> & {
    slider: AskSlider;
    ask: Message;
    /** As AskTabs'. */
    uid: string;
  } = $props();
  const t = (text: string) => props.vb.t(text);
  const answers = $derived(props.slider.answers);
  const view = $derived(askView(props.ask));
  const multi = $derived(!!answers.choices?.multi);
  const title = () => t(askTitle(view.kind));
</script>

<div
  data-ask={props.ask.id}
  data-ask-kind={view.kind}
  role={props.slider.on ? "tabpanel" : "group"}
  aria-labelledby={props.slider.on
    ? `${props.uid}-tab-${props.ask.id}`
    : undefined}
  aria-label={props.slider.on ? undefined : title()}
  class="flex min-w-0 flex-col gap-3"
>
  {#if props.slider.on}<p class="m-0 min-w-0">
      <span class="font-medium">{title()}</span>{#if view.header}<span
          class="text-muted-foreground">{` · ${view.header}`}</span
        >{/if}
    </p>{/if}
  <AskBody {view} room={props.room} vb={props.vb} navigate={props.navigate} />

  <div data-ask-options class="flex min-w-0 flex-col gap-1">
    <div
      role={multi ? "group" : "radiogroup"}
      aria-label={title()}
      class="flex min-w-0 flex-col gap-1"
    >
      {#each answers.rows as row, index (index)}{#if row.kind !== "type"}<AskOption
            slider={props.slider}
            {index}
            sending={props.sending}
            t={props.vb.t}
          />{/if}{/each}
    </div>
    <AskOption
      slider={props.slider}
      index={answers.rows.length - 1}
      sending={props.sending}
      t={props.vb.t}
    />
  </div>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <small
      aria-hidden="true"
      class="hidden text-xs text-muted-foreground md:inline"
      >{props.slider.on
        ? t("1–9 escolhe · ←/→ muda de pedido · Esc recolhe")
        : t("1–9 escolhe · Enter confirma · Esc recolhe")}</small
    >{#if multi}<Button
        size="sm"
        data-ask-confirm
        disabled={props.sending || !answers.picked.length}
        aria-busy={props.sending || undefined}
        onclick={answers.confirm}
        >{#if props.sending}<Spinner size="sm" />{/if}{props.slider.on
          ? t("Próxima")
          : t("Enviar")}</Button
      >{/if}
  </div>
</div>
