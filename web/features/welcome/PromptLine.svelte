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
   * `box`: the prompt in a box two lines high that scrolls, with "Copiar prompt" over its corner, and a click on the
   * box copies too (Pamela, thread 0d4fa0f9 msg 10589: the sheet of "Adicionar agent").
   */
  let {
    lang,
    prompt,
    copied = $bindable("idle"),
    box: boxed = false,
    share = "",
  }: {
    lang: ApplicationLanguage;
    prompt: string;
    copied?: "idle" | "done" | "failed";
    box?: boolean;
    /** With `box`, on a phone: the button's text, under the prompt, and it opens the share sheet with it in place of copying. */
    share?: string;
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
  const shares = $derived(!!share && typeof navigator.share === "function");
  async function copy() {
    if (shares) {
      try {
        await navigator.share({ text: prompt });
        copied = "done";
      } catch {
        // Closed the share sheet: nothing to do.
      }
      return;
    }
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

{#if boxed && copied !== "failed"}<div
    class="relative w-full min-w-0 [contain:inline-size]"
    data-prompt-box
  >
    <button
      type="button"
      data-welcome-prompt
      onclick={copy}
      class={[
        "block w-full cursor-pointer rounded-control bg-muted py-2 pl-3 text-left font-mono text-xs/[1.375rem] text-foreground",
        shares ? "pr-3" : "pr-40",
      ]}
      ><span
        bind:this={box}
        class="block h-11 overflow-y-auto break-words whitespace-pre-wrap"
        >{prompt}</span
      ></button
    ><Button
      size="sm"
      class={shares ? "mt-2 w-full" : "absolute top-1.5 right-1.5"}
      data-prompt-copy
      onclick={copy}
      >{#if shares}<Icon icon="share-06" size={14} />{share}{:else}<Icon
          icon={copied === "done" ? "check" : "copy-01"}
          size={14}
        />{say(copied === "done" ? "copied" : "copyPrompt")}{/if}</Button
    >
  </div>{:else}<div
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
  </div>{/if}
{#if copied === "failed"}<p
    class="m-0 text-xs text-muted-foreground"
    data-welcome-copy-failed
  >
    {say("copyFailed")}
  </p>{/if}
