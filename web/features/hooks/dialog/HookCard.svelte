<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Hook, HookNotify } from "../api";
  import type { HookCards } from "./cards.svelte";
  import HookAddress from "./HookAddress.svelte";
  import HookMentions, { type Mentionable } from "./HookMentions.svelte";
  import HookName from "./HookName.svelte";
  import HookNotifications from "./HookNotifications.svelte";
  import HookPicture from "./HookPicture.svelte";
  import HookWake from "./HookWake.svelte";
  import type { Translate } from "../../../lib/translate";
  import { curlExample } from "./text";

  /** All that one webhook has: its picture, its settings, its address and how to use it. */
  let {
    hook,
    main,
    people,
    cards,
    t,
  }: {
    hook: Hook;
    /** Of the room's main conversation. */
    main: boolean;
    people: Mentionable[];
    cards: HookCards;
    t: Translate;
  } = $props();
  const pick = () => cards.picture.pick(hook.id);
  const removePicture = () => void cards.picture.remove(hook);
  const typeName = (value: string) => cards.settings.typeName(hook, value);
  const saveName = () => void cards.settings.saveName(hook);
  const saveNotify = (value: HookNotify) =>
    void cards.settings.saveNotify(hook, value);
  const saveWake = (wake: boolean) => void cards.settings.saveWake(hook, wake);
  const saveMention = (email: string, on: boolean) =>
    void cards.settings.saveMention(hook, email, on);
  const copy = () => void cards.copying.copy(hook);
  const askToRotate = () => cards.question.ask("rotate", hook);
  const askToRevoke = () => cards.question.ask("revoke", hook);
</script>

<div class="grid gap-4" data-hook-card>
  <HookPicture
    id={hook.id}
    url={hook.avatar_url}
    onpick={pick}
    onremove={removePicture}
    {t}
  />
  <HookName
    id={hook.id}
    name={cards.settings.name(hook)}
    oninput={typeName}
    onsave={saveName}
    {t}
  />
  <HookNotifications {hook} onchange={saveNotify} {t} />
  {#if hook.scope === "room"}<HookWake
      id={hook.id}
      wake={hook.wake}
      onchange={saveWake}
      {t}
    />{/if}
  <HookMentions
    id={hook.id}
    allowed={hook.allowed_mentions}
    {people}
    onchange={saveMention}
    {t}
  />
  <HookAddress
    id={hook.id}
    url={hook.url}
    {main}
    copied={cards.copying.copied === hook.id}
    oncopy={copy}
    {t}
  />
  <div class="grid gap-1">
    <p class="m-0 text-xs font-medium">{t("Como usar")}</p>
    <code
      data-hook-curl
      class="rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
      >{curlExample(hook, t)}</code
    >
  </div>
  <div class="flex justify-end gap-2">
    <Button
      variant="ghost"
      size="sm"
      data-hook-rotate={hook.id}
      onclick={askToRotate}
      ><Icon icon="refresh-cw-01" size={16} />{t("Girar")}</Button
    >
    <Button
      variant="ghost"
      size="sm"
      data-hook-revoke={hook.id}
      onclick={askToRevoke}
      ><Icon icon="trash-01" size={16} />{t("Revogar")}</Button
    >
  </div>
</div>
