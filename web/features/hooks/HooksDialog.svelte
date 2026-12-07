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
  import { createHooksApi, hookTime, type Hook } from "./api";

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
      const made = await api.create(value);
      hooks = [made, ...(hooks ?? [])];
      name = "";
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
      ? t("usado {when}", { when: ago(hookTime(hook.last_used_at)) })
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
              <span
                aria-hidden="true"
                class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                ><Icon icon="link-01" size={16} /></span
              >
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium"
                  >{hook.name}</span
                >
                <span class="block truncate text-xs text-muted-foreground"
                  >{lastUsed(hook)}</span
                >
              </span>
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
