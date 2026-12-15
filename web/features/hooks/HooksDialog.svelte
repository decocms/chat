<script lang="ts">
  import { onMount } from "svelte";
  import Alert from "../../lib/studio/Alert.svelte";
  import AlertDescription from "../../lib/studio/AlertDescription.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Field from "../../lib/components/Field.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { copyChatText } from "../chat/clipboard";
  import {
    avatarProblem,
    createHooksApi,
    HOOK_MENTIONS_MAX,
    type Hook,
    type HookNotify,
  } from "./api";
  import Avatar, { forgetPicture } from "../../lib/components/Avatar.svelte";

  /**
   * The webhooks of one thread (Discord-style): a URL that another system posts to, with no account. "Novo webhook"
   * makes one at once with a default name ("Webhook", "Webhook 2"…) and opens its card: name, picture (optional; the
   * default tile otherwise), notifications (silent, unread or push), who it may @mention (`people`: the room's people),
   * URL with copy and the warning, a curl example, rotate and revoke. On the main thread, "Novo webhook de threads"
   * makes a room webhook (`scope: "room"`): each post with a title opens a new thread, and its card has "Acordar os
   * agents" (`wake`). The URL is the
   * credential, so it is always shown (the server keeps it sealed). `api` is injectable so tests and screens can use
   * a fake server.
   */
  let {
    open = $bindable(false),
    onOpenChange,
    roomId,
    thread,
    t,
    ago,
    people = [],
    api = createHooksApi(roomId, thread),
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    roomId: string;
    thread: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    ago: (ts: number) => string;
    /** The room's people (never agents), for the allowed mentions. */
    people?: { email: string; name: string }[];
    api?: ReturnType<typeof createHooksApi>;
  } = $props();

  // The room's main thread: the text says "the room's main conversation", not "this thread".
  const main = $derived(thread === "main");
  let hooks = $state<Hook[] | null>(null);
  let loadFailed = $state(false);
  let creating = $state(false);
  let error = $state("");
  let copied = $state("");
  let expanded = $state("");
  // The name being typed in the open card, by hook id.
  let names = $state<Record<string, string>>({});
  let ask = $state<{ kind: "rotate" | "revoke"; hook: Hook } | null>(null);
  let confirmOpen = $state(false);
  let busy = $state(false);
  let pickerFor = "";
  let picker = $state<HTMLInputElement>();
  const accept = "image/png,image/jpeg,image/webp";

  async function load() {
    loadFailed = false;
    try {
      hooks = await api.list();
    } catch {
      loadFailed = true;
    }
  }
  onMount(() => void load());

  /** "Webhook", else the first free "Webhook 2", "Webhook 3"… in this thread. */
  function defaultName(): string {
    const taken = new Set((hooks ?? []).map((hook) => hook.name));
    const base = t("Webhook");
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  const replace = (next: Hook) =>
    (hooks = (hooks ?? []).map((item) => (item.id === next.id ? next : item)));

  async function create(scope?: "room") {
    if (creating) return;
    creating = true;
    error = "";
    try {
      const made = await api.create(defaultName(), scope);
      hooks = [made, ...(hooks ?? [])];
      expanded = made.id;
    } catch {
      error = t("Não deu pra criar o webhook. Tente de novo.");
    } finally {
      creating = false;
    }
  }
  function toggle(hook: Hook) {
    expanded = expanded === hook.id ? "" : hook.id;
    error = "";
  }
  /** The name field saves when it loses focus or on Enter, if it changed and is not empty. */
  async function saveName(hook: Hook) {
    const value = (names[hook.id] ?? hook.name).trim();
    if (!value || value === hook.name) {
      delete names[hook.id];
      return;
    }
    try {
      replace(await api.rename(hook.id, value));
      error = "";
      // A newer edit typed while this saved is kept, and saves on its own blur.
      if (names[hook.id] === value) delete names[hook.id];
    } catch {
      error = t("Não deu pra renomear o webhook. Tente de novo.");
    }
  }
  function pickImage(id: string) {
    pickerFor = id;
    picker?.click();
  }
  /** A file the server would refuse says why, before the upload. */
  async function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !pickerFor) return;
    const problem = avatarProblem(file);
    if (problem) {
      error =
        problem === "type"
          ? t("Use uma imagem PNG, JPEG ou WebP.")
          : problem === "empty"
            ? t("A imagem está vazia. Escolha outra.")
            : t("A imagem passa de 256 KB. Escolha uma menor.");
      return;
    }
    error = "";
    try {
      const next = await api.setAvatar(pickerFor, file);
      if (next.avatar_url) forgetPicture(next.avatar_url);
      replace(next);
    } catch {
      error = t("Não deu pra enviar a imagem. Tente de novo.");
    }
  }
  async function removeImage(hook: Hook) {
    try {
      replace(await api.clearAvatar(hook.id));
    } catch {
      error = t("Não deu pra remover a imagem. Tente de novo.");
    }
  }
  async function copy(hook: Hook) {
    try {
      await copyChatText(hook.url);
      copied = hook.id;
      setTimeout(() => {
        if (copied === hook.id) copied = "";
      }, 2000);
    } catch {
      error = t("Não consegui copiar o link.");
    }
  }
  function confirm(kind: "rotate" | "revoke", hook: Hook) {
    ask = { kind, hook };
    error = "";
    confirmOpen = true;
  }
  async function act() {
    if (!ask || busy) return;
    const { kind, hook } = ask;
    busy = true;
    try {
      if (kind === "revoke") {
        await api.revoke(hook.id);
        hooks = (hooks ?? []).filter((item) => item.id !== hook.id);
      } else replace(await api.rotate(hook.id));
    } catch {
      error =
        kind === "revoke"
          ? t("Não deu pra revogar o webhook. Tente de novo.")
          : t("Não deu pra girar o token. Tente de novo.");
    } finally {
      busy = false;
      confirmOpen = false;
    }
  }
  const notifyItems = $derived<
    { value: HookNotify; label: string; description: string }[]
  >([
    {
      value: "silent",
      label: t("Silencioso"),
      description: t("Só aparece na thread"),
    },
    {
      value: "unread",
      label: t("Não lida"),
      description: t("Marca a thread como não lida, sem push"),
    },
    {
      value: "push",
      label: t("Push"),
      description: t("Não lida e notificação no celular e no computador"),
    },
  ]);
  async function saveNotify(hook: Hook, notify: HookNotify) {
    if (notify === hook.notify) return;
    try {
      replace(await api.update(hook.id, { notify }));
      error = "";
    } catch {
      error = t("Não deu pra salvar as notificações. Tente de novo.");
    }
  }
  async function saveWake(hook: Hook, wake: boolean) {
    if (wake === hook.wake) return;
    try {
      replace(await api.update(hook.id, { wake }));
      error = "";
    } catch {
      error = t("Não deu pra salvar o despertar dos agents. Tente de novo.");
    }
  }
  async function toggleMention(hook: Hook, email: string, on: boolean) {
    const next = on
      ? [...new Set([...hook.allowed_mentions, email])]
      : hook.allowed_mentions.filter((item) => item !== email);
    try {
      replace(await api.update(hook.id, { allowed_mentions: next }));
      error = "";
    } catch {
      error = t("Não deu pra salvar quem pode ser mencionado. Tente de novo.");
    }
  }
  const lastUsed = (hook: Hook) =>
    hook.last_used_at
      ? t("usado {when}", { when: ago(hook.last_used_at) })
      : t("nunca usado");
  const curl = (hook: Hook) =>
    hook.scope === "room"
      ? `curl -X POST -H 'Content-Type: application/json' -d '{"title": "${t("Título da thread")}", "text": "${t("Olá do webhook")}", "key": "evento-1"}' ${hook.url}`
      : `curl -X POST -H 'Content-Type: application/json' -d '{"text": "${t("Olá do webhook")}"}' ${hook.url}`;
</script>

{#snippet newButton()}
  <div class="flex flex-wrap justify-end gap-2">
    {#if main}<Button
        variant="outline"
        data-hook-new-room
        disabled={creating}
        onclick={() => void create("room")}
        ><Icon icon="plus" size={16} />{t("Novo webhook de threads")}</Button
      >{/if}
    <Button data-hook-new disabled={creating} onclick={() => void create()}
      >{#if creating}<Spinner size="xs" />{:else}<Icon
          icon="plus"
          size={16}
        />{/if}{t("Novo webhook")}</Button
    >
  </div>
{/snippet}

<input
  bind:this={picker}
  type="file"
  {accept}
  class="hidden"
  data-hook-file
  onchange={chosen}
/>

<TitledDialog
  bind:open
  {onOpenChange}
  title={t("Webhooks")}
  description={main
    ? t(
        "Um endereço que outro sistema usa para postar na conversa principal da sala, sem conta.",
      )
    : t(
        "Um endereço que outro sistema usa para postar nesta thread, sem conta.",
      )}
  closeLabel={t("Fechar")}
  class="max-w-xl"
>
  <div data-hooks class="grid gap-4">
    {#if error}<p role="alert" class="m-0 text-sm text-destructive">
        {error}
      </p>{/if}
    {#if loadFailed}
      <p role="alert" class="m-0 text-sm text-destructive">
        {t("Não deu pra carregar os webhooks.")}
        <Button variant="ghost" size="sm" onclick={() => void load()}
          >{t("Tentar de novo")}</Button
        >
      </p>
    {:else if hooks === null}
      <div class="flex justify-center p-4"><Spinner /></div>
    {:else if hooks.length === 0}
      <PaneEmpty
        icon="zap"
        title={t("Nenhum webhook ainda")}
        description={t(
          "Crie um webhook e use a URL para postar aqui a partir do financeiro, da loja ou do CI. As mensagens não acordam agents.",
        )}
        action={newButton}
      />
    {:else}
      {@render newButton()}
      <ul class="m-0 grid list-none gap-3 p-0">
        {#each hooks as hook (hook.id)}
          <li
            data-hook={hook.id}
            data-open={expanded === hook.id ? "" : undefined}
            class="grid gap-3 rounded-lg border border-border p-3"
          >
            <button
              type="button"
              data-hook-toggle={hook.id}
              aria-expanded={expanded === hook.id}
              class="flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left font-sans text-foreground"
              onclick={() => toggle(hook)}
            >
              <Avatar
                subject={{ kind: "bot", picture: hook.avatar_url }}
                size="base"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium"
                  >{hook.name}</span
                >
                <span class="block truncate text-xs text-muted-foreground"
                  >{hook.scope === "room"
                    ? `${t("Abre uma thread por post")} · ${lastUsed(hook)}`
                    : lastUsed(hook)}</span
                >
              </span>
              <Icon
                icon={expanded === hook.id ? "chevron-up" : "chevron-down"}
                size={16}
              />
            </button>
            {#if expanded === hook.id}
              <div class="grid gap-4" data-hook-card>
                <div class="flex items-center gap-3">
                  <button
                    type="button"
                    class="cursor-pointer rounded-xl border-0 bg-transparent p-0"
                    aria-label={t("Trocar imagem")}
                    onclick={() => pickImage(hook.id)}
                    ><Avatar
                      subject={{ kind: "bot", picture: hook.avatar_url }}
                      size="chat"
                    /></button
                  >
                  <div class="grid min-w-0 flex-1 gap-1">
                    <div class="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        data-hook-image={hook.id}
                        onclick={() => pickImage(hook.id)}
                        ><Icon icon="image-01" size={16} />{t(
                          "Trocar imagem",
                        )}</Button
                      >
                      {#if hook.avatar_url}<Button
                          variant="ghost"
                          size="sm"
                          data-hook-image-remove={hook.id}
                          onclick={() => void removeImage(hook)}
                          >{t("Remover imagem")}</Button
                        >{/if}
                    </div>
                    <p class="m-0 text-xs text-muted-foreground">
                      {t(
                        "PNG, JPEG ou WebP, até 256 KB. Opcional: sem imagem usa o ícone padrão.",
                      )}
                    </p>
                  </div>
                </div>
                <Field
                  id={`hook-name-${hook.id}`}
                  label={t("Nome do webhook")}
                  hint={t("Nome que aparece nas mensagens")}
                >
                  {#snippet children(props)}
                    <Input
                      {...props}
                      value={names[hook.id] ?? hook.name}
                      oninput={(event) =>
                        (names[hook.id] = event.currentTarget.value)}
                      onblur={() => void saveName(hook)}
                      onkeydown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                      }}
                      maxlength={40}
                      autocomplete="off"
                      data-hook-name={hook.id}
                    />
                  {/snippet}
                </Field>
                <Field
                  id={`hook-notify-${hook.id}`}
                  label={t("Notificações")}
                  hint={hook.scope === "room"
                    ? t(
                        "No máximo 10 avisos por hora; depois disso as mensagens chegam em silêncio.",
                      )
                    : t(
                        "No máximo 10 avisos por hora; depois disso as mensagens chegam em silêncio. Um webhook nunca acorda agents.",
                      )}
                >
                  {#snippet children(props)}
                    <Select
                      items={notifyItems}
                      bind:value={
                        () => hook.notify,
                        (value) => void saveNotify(hook, value as HookNotify)
                      }
                    >
                      <SelectTrigger
                        {...props}
                        data-hook-notify={hook.id}
                        class="w-full"><SelectValue /></SelectTrigger
                      >
                      <SelectContent class="font-sans">
                        {#each notifyItems as item (item.value)}<SelectItem
                            value={item.value}
                            label={item.label}
                            description={item.description}
                            >{item.label}</SelectItem
                          >{/each}
                      </SelectContent>
                    </Select>
                  {/snippet}
                </Field>
                {#if hook.scope === "room"}
                  <div class="grid gap-1.5 font-sans text-sm">
                    <label
                      class="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={hook.wake}
                        data-hook-wake={hook.id}
                        onCheckedChange={(value) =>
                          void saveWake(hook, value === true)}
                      />
                      <span>{t("Acordar os agents da sala")}</span>
                    </label>
                    <p class="m-0 text-xs leading-4 text-muted-foreground">
                      {t(
                        "Cada post com title abre uma thread nova; com key, o mesmo evento não abre outra. Com esta opção, cada thread nova acorda os agents da sala, no máximo 10 por hora. No máximo 30 threads por hora.",
                      )}
                    </p>
                  </div>
                {/if}
                <div
                  class="grid gap-1.5 font-sans text-sm"
                  role="group"
                  aria-labelledby={`hook-mentions-${hook.id}`}
                  data-hook-mentions={hook.id}
                >
                  <Label id={`hook-mentions-${hook.id}`}
                    >{t("Quem o webhook pode mencionar")}</Label
                  >
                  {#if people.length}
                    <ul
                      class="m-0 grid max-h-40 list-none gap-2 overflow-y-auto rounded-control border border-border p-3"
                    >
                      {#each people as person (person.email)}
                        {@const on = hook.allowed_mentions.includes(
                          person.email,
                        )}
                        <li>
                          <label
                            class="flex cursor-pointer items-center gap-2 text-sm"
                          >
                            <Checkbox
                              checked={on}
                              disabled={!on &&
                                hook.allowed_mentions.length >=
                                  HOOK_MENTIONS_MAX}
                              data-hook-mention={person.email}
                              onCheckedChange={(value) =>
                                void toggleMention(
                                  hook,
                                  person.email,
                                  value === true,
                                )}
                            />
                            <span class="min-w-0 truncate">{person.name}</span>
                          </label>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                  <p class="m-0 text-xs leading-4 text-muted-foreground">
                    {t(
                      "Até 10 pessoas da sala. O texto usa o @ da pessoa; no máximo 3 por mensagem. Agents nunca são mencionados. A menção só avisa se as notificações não estiverem em Silencioso.",
                    )}
                  </p>
                </div>
                <div class="grid gap-2">
                  <div class="flex items-center gap-2">
                    <code
                      data-hook-url
                      class="min-w-0 flex-1 rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
                      >{hook.url}</code
                    >
                    <IconButton
                      label={copied === hook.id
                        ? t("Copiado")
                        : t("Copiar URL")}
                      data-hook-copy={hook.id}
                      onclick={() => void copy(hook)}
                      ><Icon
                        icon={copied === hook.id ? "check" : "copy-01"}
                        size={16}
                      /></IconButton
                    >
                  </div>
                  <Alert variant="warning" data-hooks-warning>
                    <Icon icon="alert-triangle" />
                    <AlertDescription
                      >{main
                        ? t(
                            "Qualquer pessoa com esta URL pode postar na conversa principal da sala. Trate como senha; se vazar, gire o token.",
                          )
                        : t(
                            "Qualquer pessoa com esta URL pode postar nesta thread. Trate como senha; se vazar, gire o token.",
                          )}</AlertDescription
                    >
                  </Alert>
                </div>
                <div class="grid gap-1">
                  <p class="m-0 text-xs font-medium">{t("Como usar")}</p>
                  <code
                    data-hook-curl
                    class="rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
                    >{curl(hook)}</code
                  >
                </div>
                <div class="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    data-hook-rotate={hook.id}
                    onclick={() => confirm("rotate", hook)}
                    ><Icon icon="refresh-cw-01" size={16} />{t("Girar")}</Button
                  >
                  <Button
                    variant="ghost"
                    size="sm"
                    data-hook-revoke={hook.id}
                    onclick={() => confirm("revoke", hook)}
                    ><Icon icon="trash-01" size={16} />{t("Revogar")}</Button
                  >
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</TitledDialog>

<ConfirmDialog
  bind:open={confirmOpen}
  {busy}
  title={ask?.kind === "revoke"
    ? t("Revogar webhook")
    : t("Girar o token do webhook")}
  description={ask?.kind === "revoke"
    ? t(
        "Revogar o webhook {name}? Quem usa essa URL passa a receber erro e as mensagens antigas ficam na thread.",
        { name: ask.hook.name },
      )
    : t(
        "Girar o token de {name}? A URL atual para de funcionar e a nova aparece na lista.",
        { name: ask?.hook.name ?? "" },
      )}
  confirmLabel={ask?.kind === "revoke" ? t("Revogar") : t("Girar")}
  cancelLabel={t("Cancelar")}
  onconfirm={() => void act()}
/>
