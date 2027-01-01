<script lang="ts">
  import ConfirmDialog from "../../../lib/components/ConfirmDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { ROW } from "./look";
  import { say, type SettingsLanguage } from "./say";
  /** Sign out here, or on every device after a question. */
  let {
    lang,
    owns,
    onLogout,
  }: {
    lang: SettingsLanguage;
    /** The page is still this account's. */
    owns: () => boolean;
    onLogout: (all: boolean) => void;
  } = $props();
  let asking = $state.raw(false);
  function signOut() {
    if (owns()) onLogout(false);
  }
  function ask() {
    if (owns()) asking = true;
  }
  function closeQuestion(open: boolean) {
    if (!open) asking = false;
  }
  function signOutEverywhere() {
    if (!asking || !owns()) return;
    asking = false;
    onLogout(true);
  }
</script>

<div class={ROW}>
  <span>{say(lang, "Sair deste aparelho", "Sign out of this device")}</span>
  <Button variant="outline" size="sm" onclick={signOut}
    >{say(lang, "Sair", "Sign out")}</Button
  >
</div>
<div class={ROW}>
  <div class="flex min-w-0 flex-col gap-0.5">
    <span
      >{say(
        lang,
        "Sair de todos os aparelhos",
        "Sign out on every device",
      )}</span
    >
  </div>
  <Button
    variant="outline"
    size="sm"
    class="border-destructive/40 text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
    onclick={ask}>{say(lang, "Sair de tudo", "Sign out everywhere")}</Button
  >
</div>
{#if asking}<ConfirmDialog
    open
    title={say(
      lang,
      "Sair de todos os aparelhos?",
      "Sign out on every device?",
    )}
    description={say(
      lang,
      "Todo navegador e celular vai pedir login de novo, este também. Seus agents conectados continuam.",
      "Every browser and phone will need to sign in again, including this one. Connected agents stay.",
    )}
    confirmLabel={say(lang, "Sair", "Sign out")}
    cancelLabel={say(lang, "Cancelar", "Cancel")}
    onOpenChange={closeQuestion}
    onconfirm={signOutEverywhere}
  />{/if}
