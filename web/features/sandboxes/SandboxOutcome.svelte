<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import {
    operationFailedKey,
    sandboxText,
    type SandboxCopyKey,
    type SandboxLocale,
  } from "./copy";
  import type { SandboxState } from "./session";

  /** How the last change of a sandbox goes: on its way, failed, or with no answer, which the person checks. */
  let {
    view,
    pending,
    lang,
    onreview,
  }: {
    view: SandboxState;
    /** A change of a sandbox or of a credential is on its way. */
    pending: boolean;
    lang: SandboxLocale;
    onreview: () => void;
  } = $props();
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
</script>

{#if pending}<p role="status">
    {text(view.operation === "setup" ? "setupPending" : "pending")}
  </p>{/if}
{#if view.phase === "error"}<p role="alert" class="text-destructive-text">
    {text(operationFailedKey(view.operation))}
  </p>{/if}
{#if view.phase === "unconfirmed"}<p role="status">
    {text("unconfirmed")}
  </p>
  {#if view.candidates.length}<p class="text-muted-foreground">
      {text("uncertainCreate")}
    </p>{/if}<Button variant="outline" onclick={onreview}
    >{text("reviewed")}</Button
  >{/if}
