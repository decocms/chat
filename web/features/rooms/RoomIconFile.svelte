<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { ICON_FILES, type IconCopy } from "./iconDialog";

  /** "Enviar imagem", and "Tirar ícone" for a room that has one. */
  let {
    busy,
    removing,
    onfile,
    onremove,
    t,
  }: {
    busy: boolean;
    removing: boolean;
    onfile: (file: File) => void;
    /** Absent: no "Tirar ícone". */
    onremove?: () => void;
    t: IconCopy;
  } = $props();
  let input = $state.raw<HTMLInputElement | null>(null);
  const choose = () => input?.click();
  const chosen = (event: { currentTarget: HTMLInputElement }) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) onfile(file);
  };
  const remove = () => onremove?.();
</script>

<div class="flex flex-wrap items-center gap-2">
  <input
    bind:this={input}
    type="file"
    class="hidden"
    aria-label={t("Enviar imagem")}
    accept={ICON_FILES}
    onchange={chosen}
  /><Button
    data-room-icon-upload
    variant="outline"
    size="sm"
    disabled={busy}
    onclick={choose}><Icon icon="image-01" />{t("Enviar imagem")}</Button
  >{#if onremove}<Button
      data-room-icon-remove
      variant="ghost-destructive"
      size="sm"
      disabled={busy}
      aria-busy={removing || undefined}
      onclick={remove}
      >{#if removing}<Spinner size="xs" />{:else}<Icon
          icon="trash-01"
        />{/if}{t("Tirar ícone")}</Button
    >{/if}
</div>
