<script lang="ts">
  import TitledDialog from "../../../lib/components/TitledDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { BotAdding } from "./adding.svelte";
  import BotMade from "./BotMade.svelte";
  import KnownBotForm from "./KnownBotForm.svelte";
  import NewBotForm from "./NewBotForm.svelte";

  /** "Adicionar bot": a new bot or one that you have, and then the secrets of the new one. */
  let { adding, t }: { adding: BotAdding; t: Translate } = $props();
  const known = () => adding.mode === "existing";
</script>

<TitledDialog
  bind:open={adding.open}
  title={t("Adicionar bot")}
  description={t(
    "Este bot recebe o que for dirigido a ele nesta sala (só mensagens públicas).",
  )}
  closeLabel={t("Fechar")}
  class="max-w-xl"
>
  <div data-bot-dialog class="grid gap-4">
    {#if adding.made}
      <BotMade
        bot={adding.made}
        pictureFailed={adding.pictureFailed}
        onclose={adding.close}
        {t}
      />
    {:else}
      <div class="flex gap-2" data-bot-mode>
        <Button
          type="button"
          size="sm"
          variant={known() ? "outline" : "default"}
          data-bot-mode-new
          onclick={adding.showNew}>{t("Bot novo")}</Button
        >
        <Button
          type="button"
          size="sm"
          variant={known() ? "default" : "outline"}
          data-bot-mode-existing
          onclick={adding.showKnown}>{t("Adicionar bot existente")}</Button
        >
      </div>
      {#if known()}<KnownBotForm
          {adding}
          known={adding.known}
          {t}
        />{:else}<NewBotForm {adding} fresh={adding.fresh} {t} />{/if}
    {/if}
  </div>
</TitledDialog>
