<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { createHooksApi } from "./api";
  import { createHookCopying } from "./dialog/copying.svelte";
  import HookCard from "./dialog/HookCard.svelte";
  import HookPictureField from "./dialog/HookPictureField.svelte";
  import HookRow from "./dialog/HookRow.svelte";
  import NewHookButtons from "./dialog/NewHookButtons.svelte";
  import { createHookPicture } from "./dialog/picture.svelte";
  import { createHookQuestion } from "./dialog/question.svelte";
  import { createHookSettings } from "./dialog/settings.svelte";
  import { hookSummary } from "./dialog/text";
  import { createWebhooks } from "./dialog/webhooks.svelte";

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

  const webhooks = createWebhooks(() => ({ api, t }));
  const parts = () => ({ api, t, webhooks });
  const settings = createHookSettings(parts),
    picture = createHookPicture(parts),
    copying = createHookCopying(parts),
    question = createHookQuestion(parts);
  const load = () => void webhooks.load();
  $effect(() => untrack(load));
  const create = (scope?: "room") => void webhooks.create(scope);
  const act = () => void question.confirm();
  const sendPicture = (file?: File) => void picture.send(file);
</script>

{#snippet newButton()}<NewHookButtons
    rooms={thread === "main"}
    creating={webhooks.creating}
    oncreate={create}
    {t}
  />{/snippet}

<HookPictureField
  bind:input={picture.input}
  label={t("Trocar imagem")}
  onchoose={sendPicture}
/>

<!-- The room's main thread: the text says "the room's main conversation", not "this thread". -->
<TitledDialog
  bind:open
  {onOpenChange}
  title={t("Webhooks")}
  description={thread === "main"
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
    {#if webhooks.error}<p
        role="alert"
        class="m-0 text-sm text-destructive-text"
      >
        {webhooks.error}
      </p>{/if}
    {#if webhooks.loadFailed}
      <p role="alert" class="m-0 text-sm text-destructive-text">
        {t("Não deu para carregar os webhooks.")}
        <Button variant="ghost" size="sm" onclick={load}
          >{t("Tentar de novo")}</Button
        >
      </p>
    {:else if webhooks.list === null}
      <div class="flex justify-center p-4"><Spinner /></div>
    {:else if webhooks.list.length === 0}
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
        {#each webhooks.list as hook (hook.id)}<HookRow
            {hook}
            open={webhooks.expanded === hook.id}
            summary={hookSummary(hook, t, ago)}
            ontoggle={webhooks.toggle}
            ><HookCard
              {hook}
              main={thread === "main"}
              {people}
              {settings}
              {picture}
              {copying}
              {question}
              {t}
            /></HookRow
          >{/each}
      </ul>
    {/if}
  </div>
</TitledDialog>

<ConfirmDialog
  bind:open={question.open}
  busy={question.busy}
  title={question.title}
  description={question.description}
  confirmLabel={question.confirmLabel}
  cancelLabel={t("Cancelar")}
  onconfirm={act}
/>
