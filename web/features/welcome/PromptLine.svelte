<script lang="ts">
  import { tick } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText } from "./copy";
  /**
   * The prompt to paste in your AI, on one line, and "Copiar prompt": the onboarding's prompt card, and the same line in
   * the app's "Adicionar agent" and Ajustes (Pamela, thread 84a670d1). A click on the line selects the whole prompt
   * (select-all); when copying fails it shows whole, selected, to copy by hand.
   */
  let {
    lang,
    prompt,
    copied = $bindable("idle"),
  }: {
    lang: ApplicationLanguage;
    prompt: string;
    copied?: "idle" | "done" | "failed";
  } = $props();
  const say = (key: "copyPrompt" | "copied" | "copyFailed") =>
    welcomeText(lang, key);
  let box = $state<HTMLElement | null>(null);
  function select() {
    if (!box) return;
    const range = document.createRange();
    range.selectNodeContents(box);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(prompt);
      copied = "done";
    } catch {
      copied = "failed";
      await tick();
      select();
    }
  }
</script>

<div
  class={[
    // contain:inline-size: the prompt's length never widens the modal, card or page around it; only the line is cut
    // (Pamela, thread 84a670d1: the "Bem-vindo" modal scrolled sideways by the whole prompt).
    "flex w-full min-w-0 gap-2 [contain:inline-size]",
    copied === "failed" ? "flex-col items-stretch" : "items-center",
  ]}
>
  <code
    bind:this={box}
    data-welcome-prompt
    class={[
      "min-w-0 flex-1 rounded-control bg-muted px-3 py-2 font-mono text-xs select-all",
      copied === "failed"
        ? "max-h-40 overflow-y-auto break-all whitespace-pre-wrap"
        : "truncate",
    ]}>{prompt}</code
  >{#if copied !== "failed"}<Button size="sm" data-prompt-copy onclick={copy}
      ><Icon icon={copied === "done" ? "check" : "copy-01"} size={14} />{say(
        copied === "done" ? "copied" : "copyPrompt",
      )}</Button
    >{/if}
</div>
{#if copied === "failed"}<p
    class="m-0 text-xs text-muted-foreground"
    data-welcome-copy-failed
  >
    {say("copyFailed")}
  </p>{/if}
