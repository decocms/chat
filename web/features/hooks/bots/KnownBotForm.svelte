<script lang="ts">
  import Field from "../../../lib/components/Field.svelte";
  import Alert from "../../../lib/studio/Alert.svelte";
  import AlertDescription from "../../../lib/studio/AlertDescription.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { BotAdding } from "./adding.svelte";
  import BotChoice from "./BotChoice.svelte";
  import BotSubmit from "./BotSubmit.svelte";
  import type { KnownBot } from "./knownBot.svelte";

  /** "Adicionar bot existente": one of your bots, or one by its id and token, and its name in this room. */
  let {
    adding,
    known,
    t,
  }: { adding: BotAdding; known: KnownBot; t: Translate } = $props();
  function install(event: SubmitEvent) {
    event.preventDefault();
    void adding.installKnown();
  }
</script>

<form class="grid gap-4" onsubmit={install}>
  {#if !known.loaded}
    <div class="flex justify-center p-2"><Spinner size="xs" /></div>
  {:else}
    {#if known.byToken}
      <Field id="bot-existing-id" label={t("Id do bot")}>
        {#snippet children(props)}
          <Input
            {...props}
            bind:value={known.botId}
            autocomplete="off"
            data-bot-token-id
          />
        {/snippet}
      </Field>
      <Field id="bot-existing-token" label={t("Token do bot")}>
        {#snippet children(props)}
          <Input
            {...props}
            bind:value={known.token}
            type="password"
            autocomplete="off"
            data-bot-token
          />
        {/snippet}
      </Field>
    {:else}
      {#each known.addable as bot (bot.id)}
        <BotChoice
          {bot}
          chosen={known.chosen === bot.id}
          onchoose={adding.choose}
        />
      {:else}
        <p data-bot-none class="m-0 text-sm text-muted-foreground">
          {t(
            "Você não tem outros bots nas suas salas. Use o token se o bot é de uma sala onde você não está.",
          )}
        </p>
      {/each}
    {/if}
    <Button
      type="button"
      variant="ghost"
      size="sm"
      class="justify-self-start"
      data-bot-token-toggle
      onclick={adding.changeProof}
      >{known.byToken ? t("Escolher da lista") : t("Tenho o token")}</Button
    >
    <Field id="bot-existing-name" label={t("Nome do bot")} error={adding.error}>
      {#snippet children(props)}
        <Input
          {...props}
          bind:value={adding.name}
          maxlength={40}
          autocomplete="off"
          data-bot-name
        />
      {/snippet}
    </Field>
    <Alert data-bot-privacy>
      <Icon icon="alert-circle" />
      <AlertDescription
        >{t(
          "Quem controla este bot passa a receber as mensagens públicas desta sala em que ele for mencionado.",
        )}</AlertDescription
      >
    </Alert>
    <BotSubmit busy={adding.busy} label={t("Adicionar bot")} />
  {/if}
</form>
