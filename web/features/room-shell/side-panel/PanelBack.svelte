<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import type { Translate } from "../../../lib/translate";
  import { HEADER_BUTTON } from "../shape";
  import { onPress } from "./press";
  /** Full screen: the chat it came from, then ›, then the tabs (Valls). A click on it leaves full screen, back to the
   *  chat; expand's ⤡ at the right still does the same. */
  let { label, t, onback }: { label: string; t: Translate; onback(): void } =
    $props();
  const back = onPress(() => onback());
</script>

<Tooltip
  ><TooltipTrigger
    >{#snippet child({ props })}<Button
        {...props}
        variant="ghost"
        size={HEADER_BUTTON}
        data-side-panel-back
        aria-label={`${t("Voltar para o chat")}: ${label}`}
        class="max-w-60 min-w-0 shrink gap-1.5 px-2 font-normal text-muted-foreground hover:text-foreground"
        onclick={back}
        ><Icon icon="message-circle-01" size={16} /><span
          class="min-w-0 truncate">{label}</span
        ></Button
      >{/snippet}</TooltipTrigger
  ><TooltipContent side="bottom">{t("Voltar para o chat")}</TooltipContent
  ></Tooltip
><Icon icon="chevron-right" size={16} class="shrink-0 text-muted-foreground" />
