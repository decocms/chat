<script lang="ts">
  import { NotificationLevel } from "../../../shared/schemas";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import { createApplicationCopy } from "../application/copy";
  import { levelDescription, levelOptions } from "./notificationLevel";

  let {
    value,
    legacyStale,
    busy,
    failed,
    lang,
    onchange,
  }: {
    value: NotificationLevel;
    legacyStale: boolean;
    busy: boolean;
    failed: boolean;
    lang: "pt" | "en";
    onchange(level: NotificationLevel): void;
  } = $props();

  const t = $derived(createApplicationCopy(lang));
  const id = $props.id();
  const levels = $derived(levelOptions(t));
  function choose(choice: string) {
    if (busy) return;
    const level = NotificationLevel.safeParse(choice);
    if (level.success) onchange(level.data);
  }
</script>

<div
  data-notification-level-setting
  class="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
>
  <span class="flex min-w-0 flex-col gap-0.5">
    <span id="{id}-label">{t("Nível de notificações")}</span>
    <span id="{id}-hint" class="text-xs leading-4 text-muted-foreground">
      {levelDescription(value, t)}
      {#if legacyStale}
        {t(
          "Os avisos de threads paradas continuam ligados até você escolher um nível.",
        )}
      {/if}
    </span>
    {#if failed}
      <span role="alert" class="text-xs text-destructive-text">
        {t("Não deu para salvar.")}
      </span>
    {/if}
  </span>
  <Select
    value={legacyStale && !busy ? "" : value}
    items={levels}
    disabled={busy}
    onValueChange={choose}
  >
    <SelectTrigger
      size="sm"
      aria-labelledby="{id}-label"
      aria-describedby="{id}-hint"
      data-notification-level
      ><SelectValue placeholder={t("Só menções")} /></SelectTrigger
    >
    <SelectContent>
      {#each levels as item (item.value)}
        <SelectItem value={item.value} label={item.label}
          >{item.label}</SelectItem
        >
      {/each}
    </SelectContent>
  </Select>
</div>
