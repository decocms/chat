<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import {
    dollars,
    sandboxStateText,
    sandboxText,
    type SandboxCopyKey,
    type SandboxLocale,
  } from "./copy";
  import { sandboxLog } from "./log";
  import {
    sandboxIdentity,
    type SandboxCard,
    type SandboxSession,
  } from "./session";

  /** One sandbox: its name, state and cost, its log, and what you can do with it. */
  let {
    card,
    log,
    locked,
    owner,
    lang,
    onterminal,
    onremove,
  }: {
    card: SandboxCard;
    /** Its setup's log as it comes in. */
    log: string | undefined;
    /** No change can start now: another one is on its way, or there is no key. */
    locked: boolean;
    owner: SandboxSession;
    lang: SandboxLocale;
    onterminal: (card: SandboxCard, trigger: HTMLElement) => void;
    onremove: (card: SandboxCard, trigger: HTMLElement) => void;
  } = $props();
  type Press = MouseEvent & { currentTarget: HTMLElement };
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
  const logText = () =>
    sandboxLog([log || card.log, card.error].filter(Boolean).join("\n"));
  const openTerminal = (event: Press) => onterminal(card, event.currentTarget);
  const pause = () => void owner.power(card.id, "pause", sandboxIdentity(card));
  const turnOn = () =>
    void owner.power(card.id, "start", sandboxIdentity(card));
  const setUp = () => void owner.setup(card.id, sandboxIdentity(card));
  const remove = (event: Press) => onremove(card, event.currentTarget);
</script>

<article
  data-sandbox-id={card.id}
  class="space-y-3 rounded-surface border border-border p-3"
>
  <div class="flex items-start gap-3">
    <div class="min-w-0 flex-1">
      <strong class="block break-words">☁ {card.name ?? text("unnamed")}</strong
      >
      <p class="m-0 text-xs text-muted-foreground">
        {sandboxStateText(card.state, lang)} · {dollars(card.rate, lang)}/h
      </p>
      <!-- The sandbox's own error stays in its log ("Ver log"), never on the card. -->
      {#if card.error}<p class="m-0 break-words text-xs text-destructive-text">
          {text("cardFailed")}
        </p>{/if}
    </div>
    <span class="text-xs"
      >{card.cost_unknown
        ? text("costUnknown")
        : dollars(card.cost, lang)}</span
    >
  </div>
  {#if log || card.error || (!card.ready && card.log)}<details>
      <summary class="cursor-pointer">{text("log")}</summary>
      <pre
        class="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{logText()}</pre>
    </details>{/if}
  <div class="flex flex-wrap gap-2">
    {#if card.state !== "deleted"}<Button
        size="sm"
        disabled={locked}
        onclick={openTerminal}>{text("terminal")}</Button
      >{/if}
    {#if card.state === "running"}<Button
        variant="outline"
        size="sm"
        disabled={locked}
        onclick={pause}>{text("pause")}</Button
      >{:else if card.state === "paused" || card.state === "stopped"}<Button
        variant="outline"
        size="sm"
        disabled={locked}
        onclick={turnOn}>{text("start")}</Button
      >{/if}
    {#if !card.ready && card.state === "running"}<Button
        variant="outline"
        size="sm"
        disabled={locked}
        onclick={setUp}>{text("setup")}</Button
      >{/if}
    <Button variant="ghost" size="sm" disabled={locked} onclick={remove}
      >{text("remove")}</Button
    >
  </div>
</article>
