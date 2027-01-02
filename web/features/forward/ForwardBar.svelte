<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import { backCloses } from "../phone-bar/backCloses.svelte";
  import {
    COMPOSER_BOX,
    COMPOSER_FRAME,
    COMPOSER_ROW,
  } from "../composer/shape";
  /**
   * The bar of selection mode ("Encaminhar"): how many messages are picked, Cancelar, Copiar and Encaminhar. It takes
   * the composer's place while selection mode is on, as in WhatsApp, with the composer's shape: the chat keeps its
   * height, so no message moves under it. Phones: Cancelar is an x and Copiar is its icon, so the count fits. A
   * narrow chat on a computer (a pane open) follows the width of the bar, so the three actions are always there: first
   * the Shift+click hint goes, then it takes the phone's form (36rem, as the room's top bar), then Encaminhar is its
   * icon (28rem) and the count is short (24rem).
   * `oncopy` is true when the package is in the clipboard (then selection mode ends and the room says "Copiado");
   * false keeps the bar, with the error in it.
   */
  let {
    count,
    vb,
    oncancel,
    onforward,
    oncopy,
  }: {
    count: number;
    vb: Pick<ChatBridge, "t">;
    oncancel: () => void;
    onforward: () => void;
    oncopy: () => Promise<boolean>;
  } = $props();
  backCloses(
    () => true,
    () => oncancel(),
  );
  let copying = $state(false),
    failed = $state(false);
  const picked = () =>
    count === 1
      ? vb.t("1 mensagem selecionada")
      : vb.t("{n} mensagens selecionadas", { n: count });
  const pickedShort = () =>
    count === 1
      ? vb.t("1 selecionada")
      : vb.t("{n} selecionadas", { n: count });
  async function copy() {
    if (copying || count === 0) return;
    copying = true;
    failed = false;
    try {
      failed = !(await oncopy());
    } catch {
      failed = true;
    } finally {
      copying = false;
    }
  }
</script>

<div
  data-forward-bar
  class={["@container shrink-0 font-sans text-sm", COMPOSER_FRAME]}
>
  <div
    role="toolbar"
    aria-label={vb.t("Encaminhar mensagens")}
    class={[
      "flex items-center gap-2 pr-3 pl-4 text-foreground max-md:pl-1.5 @max-xl:pl-1.5 md:@max-sm:pr-1.5 animate-in [--tw-enter-opacity:0] duration-150 motion-reduce:animate-none",
      COMPOSER_BOX,
      COMPOSER_ROW,
    ]}
  >
    <TooltipProvider>
      <IconButton
        label={vb.t("Cancelar")}
        data-forward-cancel
        class="md:@xl:hidden"
        onclick={oncancel}><Icon icon="x" size={16} /></IconButton
      >
    </TooltipProvider>
    <span
      role="status"
      class={[
        "min-w-0 truncate font-medium md:shrink-0",
        "md:@max-xl:shrink",
        failed && "max-md:hidden @max-xl:hidden",
      ]}
      ><span class="md:@max-sm:hidden">{picked()}</span><span
        class="hidden md:@max-sm:inline">{pickedShort()}</span
      ></span
    >
    {#if failed}<span
        role="alert"
        data-forward-copy-error
        class="min-w-0 truncate text-xs text-destructive-text"
        >{vb.t("Não deu para copiar.")}</span
      >{:else}<span
        class="min-w-0 truncate text-xs text-muted-foreground max-md:hidden @max-3xl:hidden"
        >{vb.t("Shift+clique seleciona um intervalo")}</span
      >{/if}
    <span class="ml-auto flex shrink-0 items-center gap-1">
      <Button
        variant="ghost"
        data-forward-cancel
        class="max-md:hidden @max-xl:hidden"
        onclick={oncancel}>{vb.t("Cancelar")}</Button
      >
      <Button
        variant="outline"
        data-forward-copy
        title={vb.t("Copiar")}
        disabled={!count || copying}
        onclick={copy}
        >{#if copying}<Spinner />{:else}<Icon
            icon="copy-01"
            size={16}
          />{/if}<span class="max-md:sr-only @max-xl:sr-only"
          >{vb.t("Copiar")}</span
        ></Button
      >
      <Button
        data-forward-open
        title={vb.t("Encaminhar")}
        disabled={!count}
        onclick={onforward}
        ><Icon icon="share-06" size={16} /><span class="md:@max-md:sr-only"
          >{vb.t("Encaminhar")}</span
        ></Button
      >
    </span>
  </div>
</div>
