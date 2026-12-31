<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { IconCopy } from "./iconDialog";

  /** The agent's row, like the other offers (AppOffer): a glyph, what it does in one line, and a small button on the
   *  right. It comes first, so it stays the main way. */
  let {
    agent,
    asking,
    missing,
    busy,
    onask,
    onturnon,
    t,
  }: {
    /** Your agent in this room: "on" asks it, "off" offers to switch it on. */
    agent: "on" | "off";
    /** The request or the switch is on its way. */
    asking: boolean;
    /** The switch did not find an agent of yours to turn on. */
    missing: boolean;
    busy: boolean;
    onask?: () => void;
    onturnon?: () => void;
    t: IconCopy;
  } = $props();
  const askAgent = () => onask?.();
  const turnOn = () => onturnon?.();
</script>

<div
  data-room-icon-agent={agent}
  class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border px-3 py-2.5"
>
  <span
    aria-hidden="true"
    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"
    ><Icon icon="stars-01" size={16} /></span
  >
  <div class="grid min-w-0 flex-1 basis-44">
    <span class="text-sm font-medium break-words"
      >{t("Criar com o seu agent")}</span
    >
    <span class="text-xs break-words text-muted-foreground"
      >{agent === "on"
        ? t("Ele desenha 3 opções na sua máquina e posta aqui.")
        : missing
          ? t("Nenhum agent seu está conectado. Conecte em Seus agents.")
          : t("Seu agent está desligado nesta sala.")}</span
    >
  </div>
  {#if agent === "on"}<Button
      data-room-icon-agent-ask
      size="sm"
      class="ml-auto"
      disabled={asking || busy}
      aria-busy={asking || undefined}
      onclick={askAgent}
      >{#if asking}<Spinner size="xs" />{/if}{t("Pedir opções")}</Button
    >{:else}<Button
      data-room-icon-agent-on
      size="sm"
      class="ml-auto"
      variant="outline"
      disabled={asking || busy}
      aria-busy={asking || undefined}
      onclick={turnOn}
      >{#if asking}<Spinner size="xs" />{/if}{t("Ligar agent")}</Button
    >{/if}
</div>
