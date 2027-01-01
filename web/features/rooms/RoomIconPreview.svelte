<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import ImagePicker from "../../lib/components/ImagePicker.svelte";
  import { ICON_FILES, type IconCopy } from "./iconDialog";
  import type { IconPick } from "./iconPick.svelte";

  /** The icon now, or the one picked, with the room's name. A click on it opens the file picker. */
  let {
    title,
    icon,
    disabled,
    pick,
    t,
  }: {
    title: string;
    icon: string | null | undefined;
    disabled: boolean;
    pick: IconPick;
    t: IconCopy;
  } = $props();
</script>

<div class="flex min-w-0 items-center gap-3">
  <ImagePicker
    shape="square"
    label={t("Enviar imagem")}
    dropLabel={t("Solte para enviar")}
    accept={ICON_FILES}
    busy={pick.working}
    {disabled}
    onfile={pick.pickFile}
    ><Avatar
      subject={{ kind: "room", title, picture: pick.picked?.url ?? icon }}
      size="xl"
    /></ImagePicker
  >
  <div class="min-w-0">
    <p data-room-icon-title class="m-0 truncate text-base font-semibold">
      {title.trim() || t("Nova sala")}
    </p>
    <p class="m-0 text-xs text-muted-foreground">
      {pick.picked
        ? t("Prévia · salve para usar")
        : icon
          ? t("Todos da sala veem este ícone")
          : t("Sem ícone por enquanto")}
    </p>
  </div>
</div>
