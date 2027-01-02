<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import BotTag from "../BotTag.svelte";
  import type { Bot } from "../botsApi";

  /** A bot of the room: its picture (click to change it), its name, and "Pode acordar agents" under them. */
  let {
    bot,
    onpick,
    onclear,
    onwake,
    onremove,
    t,
  }: {
    bot: Bot;
    onpick: (id: string) => void;
    /** Takes its picture away. */
    onclear: (bot: Bot) => void;
    onwake: (bot: Bot, wake: boolean) => void;
    onremove: (bot: Bot) => void;
    t: Translate;
  } = $props();
  const switchId = $props.id();
  const pick = () => onpick(bot.id);
  const clear = () => onclear(bot);
  const remove = () => onremove(bot);
  const wake = (value: boolean | "indeterminate") =>
    onwake(bot, value === true);
  const pickLabel = () => t("Trocar imagem de {name}", { name: bot.name });
  const clearLabel = () => t("Remover imagem de {name}", { name: bot.name });
  const removeLabel = () => t("Remover {name}", { name: bot.name });
</script>

<div data-bot={bot.id} class="flex min-h-9 items-center gap-2 rounded-lg px-2">
  <button
    type="button"
    class="shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
    aria-label={pickLabel()}
    data-bot-image={bot.id}
    onclick={pick}
    ><Avatar
      subject={{ kind: "bot", picture: bot.avatar_url }}
      size="base"
      class="size-7 rounded-md"
    /></button
  >
  {#if bot.avatar_url}<IconButton
      size="icon-xs"
      label={clearLabel()}
      data-bot-image-remove={bot.id}
      onclick={clear}><Icon icon="trash-01" /></IconButton
    >{/if}
  <span class="min-w-0 flex-1 truncate">{bot.name}</span>
  <BotTag label={t("Bot instalado nesta sala")} />
  <IconButton
    variant="ghost-destructive"
    size="icon-xs"
    label={removeLabel()}
    data-bot-remove={bot.id}
    onclick={remove}><Icon icon="x" /></IconButton
  >
</div>
<div class="grid gap-1 pr-2 pb-2 pl-11">
  <label for={switchId} class="flex cursor-pointer items-center gap-2 text-xs">
    <Checkbox
      id={switchId}
      checked={!!bot.wake}
      data-bot-wake={bot.id}
      onCheckedChange={wake}
    />
    <span>{t("Pode acordar agents")}</span>
  </label>
  {#if bot.wake}<p class="m-0 text-xs leading-4 text-muted-foreground">
      {t(
        "Só os agents dos papéis que o bot chamar, no máximo 10 vezes por hora.",
      )}
    </p>{/if}
</div>
