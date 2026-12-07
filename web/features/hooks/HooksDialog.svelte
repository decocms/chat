<script lang="ts">
  import { onMount } from "svelte";
  import Alert from "../../lib/studio/Alert.svelte";
  import AlertDescription from "../../lib/studio/AlertDescription.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Field from "../../lib/components/Field.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { copyChatText } from "../chat/clipboard";
  import { avatarProblem, createHooksApi, type Hook } from "./api";

  /**
   * The webhooks of one thread (Discord-style): a URL that another system posts to, with no account. The URL is the
   * credential, so it is always shown (the server keeps it sealed) with a copy button and a warning. Any person of the
   * room can create, rotate and revoke. `api` is injectable so tests and screens can use a fake server.
   */
  let {
    open = $bindable(false),
    onOpenChange,
    roomId,
    thread,
    t,
    ago,
    api = createHooksApi(roomId, thread),
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    roomId: string;
    thread: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    ago: (ts: number) => string;
    api?: ReturnType<typeof createHooksApi>;
  } = $props();

  let hooks = $state<Hook[] | null>(null);
  let loadFailed = $state(false);
  let name = $state("");
  let creating = $state(false);
  let error = $state("");
  let copied = $state("");
  let ask = $state<{ kind: "rotate" | "revoke"; hook: Hook } | null>(null);
  let confirmOpen = $state(false);
  let busy = $state(false);
  // The create form's optional picture, and the row being renamed.
  let picked = $state<File | null>(null);
  let preview = $state("");
  let renaming = $state<{ id: string; name: string } | null>(null);
  let pickerFor = "";
  let picker = $state<HTMLInputElement>();
  const accept = "image/png,image/jpeg,image/webp";
  function pickImage(forHook: string) {
    pickerFor = forHook;
    picker?.click();
  }
  function setPreview(file: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    picked = file;
    preview = file ? URL.createObjectURL(file) : "";
  }
  /** A file the server would refuse says why, before the upload. */
  function checked(file: File): boolean {
    const problem = avatarProblem(file);
    if (problem)
      error =
        problem === "type"
          ? t("Use uma imagem PNG, JPEG ou WebP.")
          : t("A imagem passa de 256 KB. Escolha uma menor.");
    else error = "";
    return !problem;
  }
  async function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !checked(file)) return;
    if (!pickerFor) return setPreview(file);
    const id = pickerFor;
    try {
      replace(await api.setAvatar(id, file));
    } catch {
      error = t("Não deu pra enviar a imagem. Tente de novo.");
    }
  }
  const replace = (next: Hook) =>
    (hooks = (hooks ?? []).map((item) => (item.id === next.id ? next : item)));
  async function removeImage(hook: Hook) {
    try {
      replace(await api.clearAvatar(hook.id));
    } catch {
      error = t("Não deu pra remover a imagem. Tente de novo.");
    }
  }
  async function rename() {
    if (!renaming) return;
    const { id, name: value } = renaming;
    if (!value.trim()) return;
    try {
      replace(await api.rename(id, value.trim()));
      renaming = null;
    } catch {
      error = t("Não deu pra renomear o webhook. Tente de novo.");
    }
  }

  async function load() {
    loadFailed = false;
    try {
      hooks = await api.list();
    } catch {
      loadFailed = true;
    }
  }
  onMount(() => void load());

  async function create(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || creating) return;
    creating = true;
    error = "";
    try {
      let made = await api.create(value);
      hooks = [made, ...(hooks ?? [])];
      name = "";
      const file = picked;
      setPreview(null);
      if (file) {
        // The webhook exists already: a refused picture is said, and can be sent again from its row.
        try {
          made = await api.setAvatar(made.id, file);
          replace(made);
        } catch {
          error = t("Não deu pra enviar a imagem. Tente de novo.");
        }
      }
    } catch {
      error = t("Não deu pra criar o webhook. Tente de novo.");
    } finally {
      creating = false;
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
      } else {
        const next = await api.rotate(hook.id);
        hooks = (hooks ?? []).map((item) =>
          item.id === hook.id ? next : item,
        );
      }
      confirmOpen = false;
    } catch {
      error =
        kind === "revoke"
          ? t("Não deu pra revogar o webhook. Tente de novo.")
          : t("Não deu pra girar o token. Tente de novo.");
      confirmOpen = false;
    } finally {
      busy = false;
    }
  }
  const lastUsed = (hook: Hook) =>
    hook.last_used_at
      ? t("usado {when}", { when: ago(hook.last_used_at) })
      : t("nunca usado");
</script>

{#snippet createForm()}
  <form data-hook-create class="grid gap-2" onsubmit={create}>
    <Field id="hook-name" label={t("Nome do webhook")}>
      {#snippet children(props)}
        <div class="flex gap-2">
          <Input
            {...props}
            bind:value={name}
            maxlength={80}
            autocomplete="off"
            placeholder={t("Financeiro")}
          />
          <IconButton
            type="button"
            variant="outline"
            label={picked ? t("Trocar imagem") : t("Adicionar imagem")}
            data-hook-pick
            onclick={() => pickImage("")}
            >{#if preview}<img
                src={preview}
                alt=""
                data-hook-preview
                class="size-6 rounded-md object-cover"
              />{:else}<Icon icon="image-01" size={16} />{/if}</IconButton
          >
          <Button type="submit" disabled={!name.trim() || creating}
            >{#if creating}<Spinner size="xs" />{:else}<Icon
                icon="plus"
                size={16}
              />{/if}{t("Novo webhook")}</Button
          >
        </div>
      {/snippet}
    </Field>
  </form>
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
  description={t(
    "Um endereço que outro sistema usa para postar nesta thread, sem conta.",
  )}
  closeLabel={t("Fechar")}
  class="max-w-xl"
>
  <div data-hooks class="grid gap-4">
    {@render createForm()}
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
        icon="link-01"
        title={t("Nenhum webhook ainda")}
        description={t(
          "Dê um nome acima e use a URL para postar aqui a partir do financeiro, da loja ou do CI. As mensagens não acordam agents.",
        )}
      />
    {:else}
      <Alert variant="warning" data-hooks-warning>
        <Icon icon="alert-triangle" />
        <AlertDescription
          >{t(
            "Qualquer pessoa com uma URL pode postar nesta thread. Trate como senha; se vazar, gire o token.",
          )}</AlertDescription
        >
      </Alert>
      <ul class="m-0 grid list-none gap-3 p-0">
        {#each hooks as hook (hook.id)}
          <li
            data-hook={hook.id}
            class="grid gap-2 rounded-lg border border-border p-3"
          >
            <div class="flex items-center gap-2">
              {#if hook.avatar_url}<img
                  src={hook.avatar_url}
                  alt=""
                  data-hook-avatar
                  class="size-8 shrink-0 rounded-lg object-cover"
                />{:else}<span
                  aria-hidden="true"
                  class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                  ><Icon icon="link-01" size={16} /></span
                >{/if}
              <span class="min-w-0 flex-1">
                {#if renaming?.id === hook.id}<form
                    class="flex gap-1"
                    onsubmit={(event) => {
                      event.preventDefault();
                      void rename();
                    }}
                  >
                    <Input
                      bind:value={renaming.name}
                      maxlength={80}
                      aria-label={t("Nome do webhook")}
                      data-hook-rename-input
                      autocomplete="off"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!renaming.name.trim()}>{t("Salvar")}</Button
                    >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onclick={() => (renaming = null)}>{t("Cancelar")}</Button
                    >
                  </form>{:else}<span class="block truncate text-sm font-medium"
                    >{hook.name}</span
                  >{/if}
                <span class="block truncate text-xs text-muted-foreground"
                  >{lastUsed(hook)}</span
                >
              </span>
              <IconButton
                label={t("Renomear")}
                data-hook-rename={hook.id}
                onclick={() => (renaming = { id: hook.id, name: hook.name })}
                ><Icon icon="pencil-01" size={16} /></IconButton
              >
              <IconButton
                label={hook.avatar_url
                  ? t("Trocar imagem")
                  : t("Adicionar imagem")}
                data-hook-image={hook.id}
                onclick={() => pickImage(hook.id)}
                ><Icon icon="image-01" size={16} /></IconButton
              >
              {#if hook.avatar_url}<IconButton
                  label={t("Remover imagem")}
                  data-hook-image-remove={hook.id}
                  onclick={() => void removeImage(hook)}
                  ><Icon icon="x" size={16} /></IconButton
                >{/if}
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
            <div class="flex items-center gap-2">
              <code
                data-hook-url
                class="min-w-0 flex-1 rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
                >{hook.url}</code
              >
              <IconButton
                label={copied === hook.id ? t("Copiado") : t("Copiar URL")}
                data-hook-copy={hook.id}
                onclick={() => void copy(hook)}
                ><Icon
                  icon={copied === hook.id ? "check" : "copy-01"}
                  size={16}
                /></IconButton
              >
            </div>
          </li>
        {/each}
      </ul>
      <p class="m-0 text-xs text-muted-foreground">
        <Badge size="sm" variant="muted">POST</Badge>
        {t("com JSON")} <code>{'{"text": "…"}'}</code>
      </p>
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
