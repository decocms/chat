<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { sandboxText, type SandboxCopyKey, type SandboxLocale } from "./copy";
  import type { CredentialForm } from "./credentialForm.svelte";
  import type { CredentialState } from "./credentials";
  import SandboxCredential from "./SandboxCredential.svelte";

  /** The key and the token, and how the last change of one of them went. */
  let {
    saved,
    form,
    busy,
    lang,
    onremove,
    onreview,
  }: {
    saved: CredentialState;
    form: CredentialForm;
    busy: boolean;
    lang: SandboxLocale;
    onremove: (
      action: "remove-key" | "remove-token",
      trigger: HTMLElement,
    ) => void;
    /** "Já conferi": the change that nobody confirmed is over. */
    onreview: () => void;
  } = $props();
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
</script>

<SandboxCredential
  kind="key"
  configured={saved.connected}
  bind:value={form.key}
  {busy}
  {lang}
  onsave={form.save}
  oncopy={form.copy}
  {onremove}
/><SandboxCredential
  kind="token"
  configured={saved.claude}
  bind:value={form.token}
  {busy}
  {lang}
  onsave={form.save}
  oncopy={form.copy}
  {onremove}
/>
{#if form.notice}<p role="status">{form.notice}</p>{/if}
{#if saved.notice}<p role="status">
    {text(saved.notice === "removed" ? "removed" : "saved")}
  </p>{/if}
{#if saved.phase === "error"}<p role="alert" class="text-destructive-text">
    {text("failed")}
  </p>{/if}
{#if saved.phase === "unconfirmed"}<p role="status">
    {text("unconfirmed")}
  </p>
  <Button variant="outline" onclick={onreview}>{text("reviewed")}</Button>{/if}
