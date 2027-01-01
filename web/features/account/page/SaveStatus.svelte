<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { AccountState } from "../session";
  import { settingsText } from "../settings";
  import { say, type SettingsLanguage } from "./say";
  /** How the last change of your name or photo went. */
  let {
    phase,
    lang,
    onrefresh,
    onretry,
  }: {
    phase: AccountState["phase"];
    lang: SettingsLanguage;
    onrefresh: () => void;
    onretry: () => void;
  } = $props();
</script>

{#if phase === "pending" || phase === "confirming"}<p
    role="status"
    class="m-0 px-4 py-3 text-sm text-muted-foreground"
  >
    {say(lang, "Esperando confirmação…", "Waiting for confirmation…")}
  </p>{/if}
{#if phase === "error"}<p
    role="alert"
    class="m-0 px-4 py-3 text-sm text-destructive-text"
  >
    {settingsText(lang, "saveFailed")}
  </p>{/if}
{#if phase === "unconfirmed"}<div
    role="alert"
    class="flex flex-col gap-2 px-4 py-3 text-sm"
  >
    <p class="m-0">
      {settingsText(lang, "saveUnconfirmed")}
    </p>
    <div class="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onclick={onrefresh}
        >{settingsText(lang, "refresh")}</Button
      ><Button variant="outline" size="sm" onclick={onretry}
        >{settingsText(lang, "retry")}</Button
      >
    </div>
  </div>{/if}
