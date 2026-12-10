<script lang="ts">
  import { onMount } from "svelte";
  import Alert from "../../lib/studio/Alert.svelte";
  import AlertDescription from "../../lib/studio/AlertDescription.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Field from "../../lib/components/Field.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { copyChatText } from "../chat/clipboard";
  import { avatarProblem } from "./api";
  import {
    botUrlProblem,
    createBotsApi,
    type Bot,
    type InstalledBot,
  } from "./botsApi";
  import BotTag from "./BotTag.svelte";
  import HookAvatar, { forgetPicture } from "./HookAvatar.svelte";

  /**
   * The channel bots of one room (never a DM), in the people panel: each bot with its picture (click to change it,
   * a button to remove it), its "BOT" tag and a remove button, and "Adicionar bot" (name, https URL and an optional
   * picture, the webhook's picker and limits). The token and the signing secret come once, in the answer to the install,
   * so the dialog shows them with copy buttons and they are gone when it closes. `api` is injectable for tests.
   */
  let {
    roomId,
    t,
    api = createBotsApi(roomId),
  }: {
    roomId: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    api?: ReturnType<typeof createBotsApi>;
  } = $props();

  let bots = $state<Bot[] | null>(null);
  let loadFailed = $state(false);
  let error = $state("");
  let open = $state(false);
  let name = $state("");
  let url = $state("");
  let busy = $state(false);
  let formError = $state("");
  let made = $state<InstalledBot | null>(null);
  let copied = $state("");
  let ask = $state<Bot | null>(null);
  let confirmOpen = $state(false);
  const accept = "image/png,image/jpeg,image/webp";
  let picker = $state<HTMLInputElement>();
  /** Who the next chosen file is for: a bot's id, or "" for the bot being added (sent after the install). */
  let pickerFor = "";
  let image = $state<File | null>(null);
  let imageFailed = $state(false);

  const imageProblem = (file: File) => {
    const problem = avatarProblem(file);
    return problem === "type"
      ? t("Use uma imagem PNG, JPEG ou WebP.")
      : problem === "empty"
        ? t("A imagem está vazia. Escolha outra.")
        : problem
          ? t("A imagem passa de 256 KB. Escolha uma menor.")
          : "";
  };
  function pickImage(id: string) {
    pickerFor = id;
    picker?.click();
  }
  function replace(next: Bot) {
    bots = (bots ?? []).map((item) => (item.id === next.id ? next : item));
    if (next.avatar_url) forgetPicture(next.avatar_url);
  }
  async function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const why = imageProblem(file);
    if (why) {
      if (pickerFor) error = why;
      else formError = why;
      return;
    }
    if (!pickerFor) {
      image = file;
      formError = "";
      return;
    }
    error = "";
    try {
      replace(await api.setAvatar(pickerFor, file));
    } catch {
      error = t("Não deu pra enviar a imagem. Tente de novo.");
    }
  }
  async function removeImage(bot: Bot) {
    try {
      replace(await api.clearAvatar(bot.id));
    } catch {
      error = t("Não deu pra remover a imagem. Tente de novo.");
    }
  }

  async function load() {
    loadFailed = false;
    try {
      bots = await api.list();
    } catch {
      loadFailed = true;
    }
  }
  onMount(() => void load());

  function openAdd() {
    name = "";
    url = "";
    formError = "";
    made = null;
    image = null;
    imageFailed = false;
    open = true;
  }
  async function install(event: Event) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return void (formError = t("Dê um nome ao bot."));
    if (botUrlProblem(url))
      return void (formError = t(
        "Use uma URL https (porta 443), como https://exemplo.com/deco.",
      ));
    busy = true;
    formError = "";
    try {
      let result = await api.install(name.trim(), url.trim());
      // The bot exists now: a picture that fails does not undo it (the person can change it on the row).
      if (image)
        try {
          result = { ...result, ...(await api.setAvatar(result.id, image)) };
          if (result.avatar_url) forgetPicture(result.avatar_url);
        } catch {
          imageFailed = true;
        }
      made = result;
      bots = [result, ...(bots ?? [])];
    } catch {
      formError = t("Não deu pra adicionar o bot. Tente de novo.");
    } finally {
      busy = false;
    }
  }
  async function copy(key: string, value: string) {
    try {
      await copyChatText(value);
      copied = key;
      setTimeout(() => {
        if (copied === key) copied = "";
      }, 2000);
    } catch {
      formError = t("Não consegui copiar.");
    }
  }
  async function remove() {
    if (!ask || busy) return;
    const bot = ask;
    busy = true;
    try {
      await api.remove(bot.id);
      bots = (bots ?? []).filter((item) => item.id !== bot.id);
      error = "";
    } catch {
      error = t("Não deu pra remover o bot. Tente de novo.");
    } finally {
      busy = false;
      confirmOpen = false;
    }
  }
</script>

{#snippet secret(key: string, label: string, value: string)}
  <div class="grid gap-1">
    <p class="m-0 text-xs font-medium">{label}</p>
    <div class="flex items-center gap-2">
      <code
        data-bot-secret={key}
        class="min-w-0 flex-1 rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
        >{value}</code
      >
      <IconButton
        label={copied === key ? t("Copiado") : t("Copiar")}
        data-bot-copy={key}
        onclick={() => void copy(key, value)}
        ><Icon
          icon={copied === key ? "check" : "copy-01"}
          size={16}
        /></IconButton
      >
    </div>
  </div>
{/snippet}

<input
  bind:this={picker}
  type="file"
  {accept}
  class="hidden"
  data-bot-file
  onchange={chosen}
/>

<div data-bots class="space-y-0.5">
  <SectionHeader title={t("Bots")}>
    {#snippet action()}<IconButton
        size="icon-xs"
        tooltipSide="bottom"
        label={t("Adicionar bot")}
        data-bot-add
        onclick={openAdd}><Icon icon="plus" /></IconButton
      >{/snippet}
  </SectionHeader>
  {#if error}<p role="alert" class="m-0 px-2 text-xs text-destructive">
      {error}
    </p>{/if}
  {#if loadFailed}
    <p role="status" class="m-0 px-2 text-xs text-destructive">
      {t("Não deu pra carregar os bots.")}
      <Button variant="ghost" size="sm" onclick={() => void load()}
        >{t("Tentar de novo")}</Button
      >
    </p>
  {:else if bots === null}
    <div class="flex justify-center p-2"><Spinner size="xs" /></div>
  {:else}
    {#each bots as bot (bot.id)}
      <div
        data-bot={bot.id}
        class="flex min-h-9 items-center gap-2 rounded-lg px-2"
      >
        <button
          type="button"
          class="shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
          aria-label={t("Trocar imagem de {name}", { name: bot.name })}
          data-bot-image={bot.id}
          onclick={() => pickImage(bot.id)}
          ><HookAvatar src={bot.avatar_url} class="size-7 rounded-md" /></button
        >
        {#if bot.avatar_url}<IconButton
            size="icon-xs"
            label={t("Remover imagem de {name}", { name: bot.name })}
            data-bot-image-remove={bot.id}
            onclick={() => void removeImage(bot)}
            ><Icon icon="trash-01" /></IconButton
          >{/if}
        <span class="min-w-0 flex-1 truncate">{bot.name}</span>
        <BotTag label={t("Bot instalado nesta sala")} />
        <IconButton
          variant="ghost-destructive"
          size="icon-xs"
          label={t("Remover {name}", { name: bot.name })}
          data-bot-remove={bot.id}
          onclick={() => {
            ask = bot;
            error = "";
            confirmOpen = true;
          }}><Icon icon="x" /></IconButton
        >
      </div>
    {/each}
  {/if}
</div>

<TitledDialog
  bind:open
  title={t("Adicionar bot")}
  description={t(
    "Este bot recebe o que for dirigido a ele nesta sala (só mensagens públicas).",
  )}
  closeLabel={t("Fechar")}
  class="max-w-xl"
>
  <div data-bot-dialog class="grid gap-4">
    {#if made}
      <div data-bot-made class="grid gap-3">
        <Alert variant="warning" data-bot-warning>
          <Icon icon="alert-triangle" />
          <AlertDescription
            >{t(
              "Copie agora: o token e o segredo de assinatura aparecem só desta vez. Trate como senha.",
            )}</AlertDescription
          >
        </Alert>
        {#if imageFailed}<p role="alert" class="m-0 text-xs text-destructive">
            {t(
              "O bot foi adicionado, mas a imagem não subiu. Troque a imagem na lista.",
            )}
          </p>{/if}
        {#if made.token}{@render secret("token", t("Token"), made.token)}{/if}
        {#if made.signing_secret}{@render secret(
            "signing",
            t("Segredo de assinatura"),
            made.signing_secret,
          )}{/if}
        <div class="flex justify-end">
          <Button data-bot-done onclick={() => (open = false)}
            >{t("Pronto")}</Button
          >
        </div>
      </div>
    {:else}
      <form class="grid gap-4" onsubmit={install}>
        <Field id="bot-name" label={t("Nome do bot")}>
          {#snippet children(props)}
            <Input
              {...props}
              bind:value={name}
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
          error={formError}
        >
          {#snippet children(props)}
            <Input
              {...props}
              bind:value={url}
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
                onclick={() => pickImage("")}
                ><Icon icon="image-01" size={16} />{t(
                  image ? "Trocar imagem" : "Escolher imagem",
                )}</Button
              >
              {#if image}<span
                  data-bot-picked
                  class="min-w-0 truncate text-xs text-muted-foreground"
                  >{image.name}</span
                >{/if}
            </div>
            <p class="m-0 text-xs text-muted-foreground">
              {t(
                "PNG, JPEG ou WebP, até 256 KB. Opcional: sem imagem usa o ícone padrão.",
              )}
            </p>
          </div>
        </div>
        <div class="flex justify-end">
          <Button type="submit" disabled={busy} data-bot-submit
            >{#if busy}<Spinner size="xs" />{/if}{t("Adicionar bot")}</Button
          >
        </div>
      </form>
    {/if}
  </div>
</TitledDialog>

<ConfirmDialog
  bind:open={confirmOpen}
  {busy}
  title={t("Remover bot")}
  description={t(
    "Remover o bot {name} desta sala? Ele para de receber mensagens daqui e as mensagens antigas ficam na sala.",
    { name: ask?.name ?? "" },
  )}
  confirmLabel={t("Remover")}
  cancelLabel={t("Cancelar")}
  onconfirm={() => void remove()}
/>
