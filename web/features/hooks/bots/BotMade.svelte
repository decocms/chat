<script lang="ts">
  import Alert from "../../../lib/studio/Alert.svelte";
  import AlertDescription from "../../../lib/studio/AlertDescription.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { copyChatText } from "../../chat/clipboard";
  import type { InstalledBot } from "../botsApi";
  import BotSecret from "./BotSecret.svelte";

  /** The bot was added: its token and its signing secret, which the server gives only this once. */
  let {
    bot,
    pictureFailed,
    onclose,
    t,
  }: {
    bot: InstalledBot;
    pictureFailed: boolean;
    onclose: () => void;
    t: Translate;
  } = $props();
  let copied = $state.raw("");
  const asked = () =>
    t("@{asked} é de uma pessoa, então o bot ficou @{name}.", {
      asked: bot.asked ?? "",
      name: bot.name,
    });
  async function copy(name: string, value: string) {
    try {
      await copyChatText(value);
    } catch {
      // No check shows: the text stays there to select.
      return;
    }
    copied = name;
    setTimeout(() => {
      if (copied === name) copied = "";
    }, 2000);
  }
</script>

<div data-bot-made class="grid gap-3">
  <Alert variant="warning" data-bot-warning>
    <Icon icon="alert-triangle" />
    <AlertDescription
      >{t(
        "Copie agora: o token e o segredo de assinatura aparecem só desta vez. Trate como senha.",
      )}</AlertDescription
    >
  </Alert>
  {#if bot.asked}<p data-bot-asked class="m-0 text-xs text-muted-foreground">
      {asked()}
    </p>{/if}
  {#if pictureFailed}<p role="alert" class="m-0 text-xs text-destructive-text">
      {t("Bot adicionado sem a imagem.")}
    </p>{/if}
  {#if bot.token}<BotSecret
      name="token"
      label={t("Token")}
      value={bot.token}
      copied={copied === "token"}
      oncopy={copy}
      {t}
    />{/if}
  {#if bot.signing_secret}<BotSecret
      name="signing"
      label={t("Segredo de assinatura")}
      value={bot.signing_secret}
      copied={copied === "signing"}
      oncopy={copy}
      {t}
    />{/if}
  <div class="flex justify-end">
    <Button data-bot-done onclick={onclose}>{t("Pronto")}</Button>
  </div>
</div>
