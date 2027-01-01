<script lang="ts">
  import Field from "../../../lib/components/Field.svelte";
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import type { Hook, HookNotify } from "../api";
  import type { Translate } from "../../../lib/translate";
  import { notifyItems } from "./text";

  let {
    hook,
    onchange,
    t,
  }: {
    hook: Hook;
    onchange: (value: HookNotify) => void;
    t: Translate;
  } = $props();
  const items = $derived(notifyItems(t));
  const choose = (value: string) => onchange(value as HookNotify);
</script>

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
    <Select {items} bind:value={() => hook.notify, choose}>
      <SelectTrigger {...props} data-hook-notify={hook.id} class="w-full"
        ><SelectValue /></SelectTrigger
      >
      <SelectContent class="font-sans">
        {#each items as item (item.value)}<SelectItem
            value={item.value}
            label={item.label}
            description={item.description}>{item.label}</SelectItem
          >{/each}
      </SelectContent>
    </Select>
  {/snippet}
</Field>
