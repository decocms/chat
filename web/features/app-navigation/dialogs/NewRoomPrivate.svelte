<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Switch from "../../../lib/studio/Switch.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  /** "Sala privada" in "Nova sala" (shared/privateRoom.ts): the whole row is the switch's label. */
  let {
    on = $bindable(),
    disabled,
    lang,
  }: {
    on: boolean;
    disabled: boolean;
    lang: HomeLanguage;
  } = $props();
  const id = $props.id();
  const turn = (next: boolean) => {
    on = next;
  };
</script>

<label
  for={id}
  data-new-room-private={on ? "on" : "off"}
  class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5"
>
  <Icon
    icon="lock-01"
    size={16}
    class="mt-0.5 shrink-0 text-muted-foreground"
  />
  <span class="flex min-w-0 flex-1 flex-col gap-0.5">
    <span class="font-medium">{homeText(lang, "privateRoom")}</span>
    <span class="text-xs text-muted-foreground"
      >{homeText(lang, "privateRoomHelp")}</span
    >
    {#if on}<span
        data-new-room-private-note
        class="text-xs text-muted-foreground"
        >{homeText(lang, "privateRoomOn")}</span
      >{/if}
  </span>
  <Switch {id} checked={on} {disabled} onCheckedChange={turn} />
</label>
