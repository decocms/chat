<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import { dmEntry, type RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import { RED_ITEM } from "./look";
  /** The red end of a room's menu: archive it, leave it, or delete it. Each one asks first. */
  let {
    controller,
    room,
    me,
    lang,
  }: {
    controller: AppNavigationSession;
    room: RoomSummary;
    me: MeResult | null;
    lang: HomeLanguage;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  // "Você" (you and your Claude) is always on top of the list: it has nothing to archive.
  const self = () => !!dmEntry(me, room.id)?.self;
  const owned = $derived(!!room.owner && room.owner === me?.email);
  const archive = () => controller.askArchive(room.id);
  const leave = () => controller.askLeave(room.id);
  const remove = () => controller.askDelete(room.id);
</script>

{#if !room.dm}<DropdownMenuSeparator />
  <DropdownMenuItem
    variant="destructive"
    class={RED_ITEM}
    data-room-menu-archive
    onSelect={archive}><Icon icon="archive" />{t("Arquivar")}</DropdownMenuItem
  >{:else if !self()}<DropdownMenuSeparator />
  <DropdownMenuItem
    variant="destructive"
    class={RED_ITEM}
    data-room-menu-archive-dm
    onSelect={archive}
    ><Icon icon="archive" />{t("Arquivar conversa")}</DropdownMenuItem
  >{/if}{#if !room.dm && room.owner && !owned}<DropdownMenuItem
    variant="destructive"
    class={RED_ITEM}
    data-room-menu-leave
    onSelect={leave}
    ><Icon icon="log-out-01" />{t("Sair da sala")}</DropdownMenuItem
  >{/if}{#if !room.dm && !room.group && owned}<!-- Its owner deletes the room for everyone (DELETE /api/books/:id). A DM or a group is only archived. --><DropdownMenuItem
    variant="destructive"
    class={RED_ITEM}
    data-room-menu-delete
    onSelect={remove}
    ><Icon icon="trash-01" />{t("Apagar sala")}</DropdownMenuItem
  >{/if}
