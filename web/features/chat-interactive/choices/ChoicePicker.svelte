<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import ChoicePick from "./ChoicePick.svelte";
  import { OTHER, type Choosing } from "./choosing.svelte";
  import type { Choices } from "../model";

  /** Your question: its options and "Outro…". */
  let {
    choices,
    choosing,
    t,
  }: { choices: Choices; choosing: Choosing; t: ChatBridge["t"] } = $props();
  const pick = (index: number) => () => choosing.toggle(index);
</script>

<div
  role={choices.multi ? "group" : "radiogroup"}
  aria-label={t("Escolha uma opção")}
  class="flex flex-wrap gap-2"
>
  {#each choices.options as label, index (index)}<ChoicePick
      {label}
      on={choosing.isOn(index)}
      multi={choices.multi}
      onpick={pick(index)}
    />{/each}<ChoicePick
    label={t("Outro") + "…"}
    on={choosing.isOn(OTHER)}
    multi={choices.multi}
    unmarked
    onpick={pick(OTHER)}
  />
</div>
<!-- "Outro…" only opens the reply box: nothing is sent yet, and the Claude waits until the person sends their
     answer (a person read the filled ✓ as answered, and their Claude hung). Say it where they look. -->
{#if choosing.isOn(OTHER)}<small
    data-choices-other
    class="block font-medium text-foreground"
    >{t(
      "Escreva sua resposta na caixa de mensagem e envie. Seu Claude espera por ela.",
    )}</small
  >{/if}
