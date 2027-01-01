<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Hook } from "../api";
  import type { Translate } from "../../../lib/translate";

  /** The picture is optional: without one, the default tile shows. */
  let {
    id,
    url,
    onpick,
    onremove,
    t,
  }: {
    id: string;
    url: Hook["avatar_url"];
    onpick: () => void;
    onremove: () => void;
    t: Translate;
  } = $props();
</script>

<div class="flex items-center gap-3">
  <button
    type="button"
    class="cursor-pointer rounded-xl border-0 bg-transparent p-0"
    aria-label={t("Trocar imagem")}
    onclick={onpick}
    ><Avatar subject={{ kind: "bot", picture: url }} size="chat" /></button
  >
  <div class="grid min-w-0 flex-1 gap-1">
    <div class="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" data-hook-image={id} onclick={onpick}
        ><Icon icon="image-01" size={16} />{t("Trocar imagem")}</Button
      >
      {#if url}<Button
          variant="ghost"
          size="sm"
          data-hook-image-remove={id}
          onclick={onremove}>{t("Remover imagem")}</Button
        >{/if}
    </div>
    <p class="m-0 text-xs text-muted-foreground">
      {t(
        "PNG, JPEG ou WebP, até 256 KB. Opcional: sem imagem usa o ícone padrão.",
      )}
    </p>
  </div>
</div>
