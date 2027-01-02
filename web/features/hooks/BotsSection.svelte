<script lang="ts">
  import { untrack } from "svelte";
  import { forgetPicture } from "../../lib/components/Avatar.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { Translate } from "../../lib/translate";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { createBotsApi, listMyBots, type Bot, type MyBot } from "./botsApi";
  import AddBotDialog from "./bots/AddBotDialog.svelte";
  import { createBotAdding } from "./bots/adding.svelte";
  import BotRow from "./bots/BotRow.svelte";
  import { createBotList } from "./bots/list.svelte";
  import { lockedText } from "./bots/text";
  import HookPictureField from "./dialog/HookPictureField.svelte";
  import { createRowPicture } from "./dialog/picture.svelte";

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
    t: Translate;
    api?: ReturnType<typeof createBotsApi>;
    /** The bots you have a seat in, in any room of yours (GET /api/me/bots); injectable for tests. */
    myBots?: () => Promise<MyBot[]>;
  } = $props();

  const list = createBotList(() => ({ api, t }), forgetPicture);
  const adding = createBotAdding(() => ({ roomId, api, t, myBots }), list);
  const picture = createRowPicture(
    () => ({ api, t }),
    () => list,
    lockedText,
  );
  const load = () => void list.load();
  $effect(() => untrack(load));

  let asked = $state.raw<Bot | null>(null),
    confirming = $state.raw(false);
  const question = () =>
    t(
      "Remover o bot {name} desta sala? Ele para de receber mensagens daqui e as mensagens antigas ficam na sala. Se esta for a última sala do bot, o bot é apagado e o token deixa de valer.",
      { name: asked?.name ?? "" },
    );
  function askToRemove(bot: Bot) {
    asked = bot;
    list.say("");
    confirming = true;
  }
  async function remove() {
    const bot = asked;
    if (!bot || list.busy) return;
    await list.during(() => list.remove(bot));
    confirming = false;
  }
</script>

<HookPictureField
  bind:input={picture.input}
  label={t("Trocar imagem")}
  onchoose={picture.send}
  data-bot-row-file=""
/>

<div data-bots class="space-y-0.5">
  <SectionHeader title={t("Bots")}>
    {#snippet action()}<IconButton
        size="icon-xs"
        tooltipSide="bottom"
        label={t("Adicionar bot")}
        data-bot-add
        onclick={adding.start}><Icon icon="plus" /></IconButton
      >{/snippet}
  </SectionHeader>
  {#if list.error}<p
      role="alert"
      class="m-0 px-2 text-xs text-destructive-text"
    >
      {list.error}
    </p>{/if}
  {#if list.loadFailed}
    <p role="status" class="m-0 px-2 text-xs text-destructive-text">
      {t("Não deu para carregar os bots.")}
      <Button variant="ghost" size="sm" onclick={load}
        >{t("Tentar de novo")}</Button
      >
    </p>
  {:else if list.all === null}
    <div class="flex justify-center p-2"><Spinner size="xs" /></div>
  {:else}
    {#each list.all as bot (bot.id)}
      <BotRow
        {bot}
        onpick={picture.pick}
        onclear={picture.remove}
        onwake={list.saveWake}
        onremove={askToRemove}
        {t}
      />
    {/each}
  {/if}
</div>

<AddBotDialog {adding} {t} />

<ConfirmDialog
  bind:open={confirming}
  busy={list.busy}
  title={t("Remover bot")}
  description={question()}
  confirmLabel={t("Remover")}
  cancelLabel={t("Cancelar")}
  onconfirm={remove}
/>
