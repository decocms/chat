<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { copyChatText } from "../chat/clipboard";
  import type { SafeAttributes } from "./types";
  import { codeText } from "./codeText";
  /**
   * A code block (```) with a button that copies its code (Viktor #7126). The button is at the top right of the
   * block: on a screen with a mouse it shows on hover and on focus, on a touch screen it always shows. After a copy it
   * shows a check for 2 s.
   */
  let {
    attrs,
    language,
    class: className,
    t,
    children,
  }: {
    attrs: SafeAttributes;
    language?: string;
    class: string | string[];
    t: (text: string) => string;
    children: Snippet;
  } = $props();
  let pre = $state.raw<HTMLPreElement | null>(null),
    copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function copy(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!pre) return;
    try {
      await copyChatText(codeText(pre.textContent ?? ""));
    } catch {
      return;
    }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
  const stop = () => clearTimeout(timer);
  $effect(() => stop);
</script>

<div data-code-block class="group/code relative my-3 max-w-full">
  <!-- Focusable, so a keyboard can scroll a long line sideways. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre
    bind:this={pre}
    {...attrs}
    data-code-language={language}
    tabindex="0"
    class={className}>{@render children()}</pre>
  <IconButton
    label={copied ? t("Copiado") : t("Copiar código")}
    data-code-copy={copied ? "copied" : "idle"}
    onclick={copy}
    class="absolute top-1.5 right-1.5 bg-muted text-muted-foreground opacity-0 group-hover/code:opacity-100 group-focus-within/code:opacity-100 hover:bg-input hover:text-foreground focus-visible:opacity-100 data-[code-copy=copied]:opacity-100 [@media(hover:none)]:opacity-100"
    ><Icon icon={copied ? "check" : "copy-01"} size={14} /></IconButton
  >
</div>
