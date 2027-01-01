<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import { roomIcon, type RoomSummary } from "../../home/model";
  /** The room's icon in the edit dialog: "Trocar ícone" opens "Ícone da sala" over it (mock 4). */
  let {
    room,
    lang,
    onopen,
  }: {
    room: RoomSummary;
    lang: HomeLanguage;
    onopen: (room: string) => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const openPicker = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) onopen(room.id);
  };
</script>

<div data-room-icon-field class="flex min-w-0 items-center gap-3">
  <Avatar
    subject={{
      kind: "room",
      title: room.title ?? "",
      picture: roomIcon(room),
    }}
    size="lg"
  />
  <div class="min-w-0 flex-1">
    <p class="m-0 text-sm font-medium">{t("Ícone")}</p>
    <p class="m-0 text-xs text-muted-foreground">
      {room.icon
        ? t("Todos da sala veem este ícone")
        : t("Sem ícone por enquanto")}
    </p>
  </div>
  <Button data-room-icon-open variant="outline" size="sm" onclick={openPicker}
    ><Icon icon="image-01" />{room.icon
      ? t("Trocar ícone")
      : t("Escolher ícone")}</Button
  >
</div>
