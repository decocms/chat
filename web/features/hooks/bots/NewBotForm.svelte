<script lang="ts">
  import Field from "../../../lib/components/Field.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import type { Translate } from "../../../lib/translate";
  import HookPictureField from "../dialog/HookPictureField.svelte";
  import type { BotAdding } from "./adding.svelte";
  import BotSubmit from "./BotSubmit.svelte";
  import type { NewBot } from "./newBot.svelte";

  /** "Bot novo": its name, its URL and an optional picture. */
  let { adding, fresh, t }: { adding: BotAdding; fresh: NewBot; t: Translate } =
    $props();
  let picker = $state.raw<HTMLInputElement>();
  const pick = () => picker?.click();
  function install(event: SubmitEvent) {
    event.preventDefault();
    void adding.installNew();
  }
</script>

<form class="grid gap-4" onsubmit={install}>
  <Field id="bot-name" label={t("Nome do bot")}>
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
  <Field
    id="bot-url"
    label={t("URL do bot")}
    hint={t(
      "https, porta 443. Recebe os eventos assinados. Use {bot_id} no caminho ou na query para pôr o id do bot na URL (ex.: https://exemplo.com/events/{bot_id}).",
    )}
    error={adding.error}
  >
    {#snippet children(props)}
      <Input
        {...props}
        bind:value={fresh.url}
        type="url"
        placeholder="https://exemplo.com/deco"
        autocomplete="off"
        data-bot-url
      />
    {/snippet}
  </Field>
  <div class="flex items-center gap-3">
    <div class="grid min-w-0 flex-1 gap-1">
      <div class="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-bot-pick
          onclick={pick}
          ><Icon icon="image-01" size={16} />{fresh.image
            ? t("Trocar imagem")
            : t("Escolher imagem")}</Button
        >
        <HookPictureField
          bind:input={picker}
          label={t("Escolher imagem")}
          onchoose={adding.choosePicture}
          data-bot-file=""
        />
        {#if fresh.image}<span
            data-bot-picked
            class="min-w-0 truncate text-xs text-muted-foreground"
            >{fresh.image.name}</span
          >{/if}
      </div>
      <p class="m-0 text-xs text-muted-foreground">
        {t(
          "PNG, JPEG ou WebP, até 256 KB. Opcional: sem imagem usa o ícone padrão.",
        )}
      </p>
    </div>
  </div>
  <BotSubmit busy={adding.busy} label={t("Adicionar bot")} />
</form>
