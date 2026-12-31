<script lang="ts">
  import { onMount } from "svelte";
  import Alert from "../../lib/studio/Alert.svelte";
  import AlertDescription from "../../lib/studio/AlertDescription.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Field from "../../lib/components/Field.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { copyChatText } from "../chat/clipboard";
  import { avatarProblem, HooksFailure } from "./api";
  import {
    botUrlProblem,
    createBotsApi,
    listMyBots,
    type Bot,
    type MyBot,
    type InstalledBot,
  } from "./botsApi";
  import BotTag from "./BotTag.svelte";
  import Avatar, { forgetPicture } from "../../lib/components/Avatar.svelte";

  /**
   * The channel bots of one room (never a DM), in the people panel: each bot with its picture (click to change it,
   * a button to remove it), its "BOT" tag, a remove button and "Pode acordar agents" (off when the bot is added: the
   * roles that its posts mention wake only while it is on), and "Adicionar bot" (name, https URL and an optional
   * picture, the webhook's picker and limits). The token and the signing secret come once, in the answer to the install,
   * so the dialog shows them with copy buttons and they are gone when it closes. `api` is injectable for tests.
   */
  let {
    roomId,
    t,
    api = createBotsApi(roomId),
    myBots = listMyBots,
  }: {
    roomId: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    api?: ReturnType<typeof createBotsApi>;
    /** The bots you have a seat in, in any room of yours (GET /api/me/bots); injectable for tests. */
    myBots?: () => Promise<MyBot[]>;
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
  // "Bot existente": one more room for a bot you hold. Proof: a room of yours where it is seated, or its token.
  let mode = $state<"new" | "existing">("new");
  let mine = $state<MyBot[] | null>(null);
  let chosenId = $state("");
  let byToken = $state(false);
  let tokenBotId = $state("");
  let token = $state("");
  // Not the bots already here: adding them would be a 409.
  const addable = $derived(
    (mine ?? []).filter((bot) => !(bots ?? []).some((b) => b.id === bot.id)),
  );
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
  /** A bot in more than one room: only its creator (or the token) may change its picture (403). */
  const locked = (e: unknown) =>
    e instanceof HooksFailure && e.status === 403
      ? t(
          "Este bot está em mais de uma sala: só quem o criou pode trocar a imagem.",
        )
      : null;
  /** A 409 handle_taken: the bot's @ is someone's (a person, another bot, an agent here) or deco.chat's. */
  const takenText = (e: unknown) => {
    const taken = e instanceof HooksFailure ? e.taken : undefined;
    if (!taken) return null;
    const handle = taken.handle ?? "";
    if (taken.taken_by === "reserved")
      return t("@{handle} é reservado pelo deco.chat.", { handle });
    return taken.suggestion
      ? t("@{handle} já está em uso. Que tal @{suggestion}?", {
          handle,
          suggestion: taken.suggestion,
        })
      : t("@{handle} já está em uso.", { handle });
  };
  function pickImage(id: string) {
    pickerFor = id;
    picker?.click();
  }
  function replace(next: Bot) {
    // Only the list and the wake switch's own answer say `wake`: another answer keeps the one on the screen.
    bots = (bots ?? []).map((item) =>
      item.id === next.id ? { ...next, wake: next.wake ?? item.wake } : item,
    );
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
    } catch (e) {
      error = locked(e) ?? t("Não deu para enviar a imagem.");
    }
  }
  async function removeImage(bot: Bot) {
    try {
      replace(await api.clearAvatar(bot.id));
    } catch (e) {
      error = locked(e) ?? t("Não deu para remover a imagem.");
    }
  }

  async function saveWake(bot: Bot, wake: boolean) {
    if (wake === !!bot.wake) return;
    try {
      replace(await api.setWake(bot.id, wake));
      error = "";
    } catch {
      error = t("Não deu para salvar se o bot acorda agents.");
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
    mode = "new";
    chosenId = "";
    byToken = false;
    tokenBotId = "";
    token = "";
    open = true;
  }
  async function showExisting() {
    mode = "existing";
    formError = "";
    try {
      mine = await myBots();
    } catch {
      mine = [];
      formError = t("Não deu para carregar seus bots.");
    }
  }
  function choose(bot: MyBot) {
    chosenId = bot.id;
    name = bot.name;
    formError = "";
  }
  async function installExisting(event: Event) {
    event.preventDefault();
    if (busy) return;
    const picked = addable.find((bot) => bot.id === chosenId);
    const from = picked?.rooms.find((r) => r.room !== roomId)?.room;
    if (byToken ? !tokenBotId.trim() || !token.trim() : !from)
      return void (formError = byToken
        ? t("Informe o id e o token do bot.")
        : t("Escolha um bot."));
    if (!name.trim()) return void (formError = t("Dê um nome ao bot."));
    busy = true;
    formError = "";
    try {
      const added = await api.installExisting(
        name.trim(),
        byToken
          ? { bot_id: tokenBotId.trim(), token: token.trim() }
          : { bot_id: chosenId, from_room: from! },
      );
      bots = [added, ...(bots ?? [])];
      open = false;
    } catch (e) {
      formError =
        takenText(e) ??
        (byToken ? t("Id ou token incorreto.") : t("Bot não adicionado."));
    } finally {
      busy = false;
    }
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
    } catch (e) {
      formError = takenText(e) ?? t("Bot não adicionado.");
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
      formError = t("Não deu para copiar.");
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
      error = t("Não deu para remover o bot.");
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
  {#if error}<p role="alert" class="m-0 px-2 text-xs text-destructive-text">
      {error}
    </p>{/if}
  {#if loadFailed}
    <p role="status" class="m-0 px-2 text-xs text-destructive-text">
      {t("Não deu para carregar os bots.")}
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
          ><Avatar
            subject={{ kind: "bot", picture: bot.avatar_url }}
            size="base"
            class="size-7 rounded-md"
          /></button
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
      <div class="grid gap-1 pr-2 pb-2 pl-11">
        <label class="flex cursor-pointer items-center gap-2 text-xs">
          <Checkbox
            checked={!!bot.wake}
            data-bot-wake={bot.id}
            onCheckedChange={(value) => void saveWake(bot, value === true)}
          />
          <span>{t("Pode acordar agents")}</span>
        </label>
        {#if bot.wake}<p class="m-0 text-xs leading-4 text-muted-foreground">
            {t(
              "Só os agents dos papéis que o bot chamar, no máximo 10 vezes por hora.",
            )}
          </p>{/if}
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
        {#if made.asked}<p
            data-bot-asked
            class="m-0 text-xs text-muted-foreground"
          >
            {t("@{asked} é de uma pessoa, então o bot ficou @{name}.", {
              asked: made.asked,
              name: made.name,
            })}
          </p>{/if}
        {#if imageFailed}<p
            role="alert"
            class="m-0 text-xs text-destructive-text"
          >
            {t("Bot adicionado sem a imagem.")}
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
      <div class="flex gap-2" data-bot-mode>
        <Button
          type="button"
          size="sm"
          variant={mode === "new" ? "default" : "outline"}
          data-bot-mode-new
          onclick={() => (mode = "new")}>{t("Bot novo")}</Button
        >
        <Button
          type="button"
          size="sm"
          variant={mode === "existing" ? "default" : "outline"}
          data-bot-mode-existing
          onclick={() => void showExisting()}
          >{t("Adicionar bot existente")}</Button
        >
      </div>
      {#if mode === "existing"}
        <form class="grid gap-4" onsubmit={installExisting}>
          {#if mine === null}
            <div class="flex justify-center p-2"><Spinner size="xs" /></div>
          {:else}
            {#if !byToken}
              {#if addable.length === 0}
                <p data-bot-none class="m-0 text-sm text-muted-foreground">
                  {t(
                    "Você não tem outros bots nas suas salas. Use o token se o bot é de uma sala onde você não está.",
                  )}
                </p>
              {/if}
              {#each addable as bot (bot.id)}
                <button
                  type="button"
                  data-bot-choice={bot.id}
                  aria-pressed={chosenId === bot.id}
                  class="flex cursor-pointer flex-col items-start rounded-lg border border-border bg-transparent px-3 py-2 text-left text-sm aria-pressed:border-primary"
                  onclick={() => choose(bot)}
                >
                  <span class="font-medium">{bot.name}</span>
                  <span class="text-xs text-muted-foreground"
                    >{bot.rooms.map((r) => r.title).join(", ")}</span
                  >
                </button>
              {/each}
            {:else}
              <Field id="bot-existing-id" label={t("Id do bot")}>
                {#snippet children(props)}
                  <Input
                    {...props}
                    bind:value={tokenBotId}
                    autocomplete="off"
                    data-bot-token-id
                  />
                {/snippet}
              </Field>
              <Field id="bot-existing-token" label={t("Token do bot")}>
                {#snippet children(props)}
                  <Input
                    {...props}
                    bind:value={token}
                    type="password"
                    autocomplete="off"
                    data-bot-token
                  />
                {/snippet}
              </Field>
            {/if}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="justify-self-start"
              data-bot-token-toggle
              onclick={() => {
                byToken = !byToken;
                formError = "";
              }}>{byToken ? t("Escolher da lista") : t("Tenho o token")}</Button
            >
            <Field
              id="bot-existing-name"
              label={t("Nome do bot")}
              error={formError}
            >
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
            <Alert data-bot-privacy>
              <Icon icon="alert-circle" />
              <AlertDescription
                >{t(
                  "Quem controla este bot passa a receber as mensagens públicas desta sala em que ele for mencionado.",
                )}</AlertDescription
              >
            </Alert>
            <div class="flex justify-end">
              <Button type="submit" disabled={busy} data-bot-submit
                >{#if busy}<Spinner size="xs" />{/if}{t(
                  "Adicionar bot",
                )}</Button
              >
            </div>
          {/if}
        </form>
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
    {/if}
  </div>
</TitledDialog>

<ConfirmDialog
  bind:open={confirmOpen}
  {busy}
  title={t("Remover bot")}
  description={t(
    "Remover o bot {name} desta sala? Ele para de receber mensagens daqui e as mensagens antigas ficam na sala. Se esta for a última sala do bot, o bot é apagado e o token deixa de valer.",
    { name: ask?.name ?? "" },
  )}
  confirmLabel={t("Remover")}
  cancelLabel={t("Cancelar")}
  onconfirm={() => void remove()}
/>
