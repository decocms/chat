<script lang="ts">
  import type { Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import { localTimes } from "../chat/time";
  import CardFiles from "./cards/CardFiles.svelte";
  import CardMenu from "./cards/CardMenu.svelte";
  import { broadcastCard, threadCards } from "./cards/cards";
  import { createDoneMarks } from "./cards/done.svelte";
  import ThreadCard from "./cards/ThreadCard.svelte";
  import ThreadRenameDialog from "./ThreadRenameDialog.svelte";
  /** The threads that started from a message, as cards under it. */
  let {
    room,
    messageId,
    actions,
    vb,
  }: { room: Room; messageId: number; actions: ChatActions; vb: ChatBridge } =
    $props();
  type Epic = Room["epics"][number];
  const cards = $derived(threadCards(room, messageId, vb.unreadIn));
  const marks = createDoneMarks(() => actions.threadDone);
  let menu = $state.raw<{
    id: string;
    point: MenuPoint;
    seenId: number;
  } | null>(null);
  // The card whose rename dialog is open (ThreadMenu's "Renomear thread": a DM's threads have only their cards).
  let renameOpen = $state(false),
    renaming = $state.raw({ id: "", title: "" });
  const epicOf = (id: string) => room.epics.find((epic) => epic.id === id);
  const menuOf =
    (id: string, seenId: number) =>
    (trigger: HTMLElement, point?: MenuPoint) => {
      const box = trigger.getBoundingClientRect();
      menu = {
        id,
        seenId,
        point: point ?? { x: box.left + 12, y: box.bottom },
      };
    };
  const closeMenu = () => {
    menu = null;
  };
  const startRename = (epic: Epic) => {
    renaming = { id: epic.id, title: localTimes(epic.title) };
    renameOpen = true;
  };
  const saveTitle = (title: string) =>
    actions.threadMenu?.rename?.(renaming.id, title);
  const openOf = (id: string) => () => {
    if (epicOf(id)) actions.navigateRich?.({ kind: "thread", id });
  };
  const markOf = (id: string) => () => marks.mark(id);
</script>

<!-- One block for every card and its files: whatever holds it (a system line's centered row) sees one full-width
     child, never a card beside its files (Gui #13281). -->
{#if cards.length}<div class="w-full min-w-0">
    {#each cards as model (model.epic.id)}
      {@const id = model.epic.id}
      <ThreadCard
        {model}
        broadcast={broadcastCard(model.epic, room.me, marks.isDone(id))}
        {vb}
        open={openOf(id)}
        markDone={markOf(id)}
        menu={actions.threadMenu ? menuOf(id, model.last?.id ?? 0) : undefined}
      />
      {#if marks.failed === id}<p
          role="alert"
          class="m-0 mt-1 text-xs text-destructive-text"
        >
          {vb.t("Não deu para marcar como feita.")}
        </p>{/if}
      {#if model.files.length}<CardFiles
          files={model.files}
          roomId={room.id}
          open={actions.openFileReference}
        />{/if}
    {/each}
  </div>{/if}
{#key menu}{#if menu && actions.threadMenu}{@const epic = epicOf(
      menu.id,
    )}{#if epic}<CardMenu
        {epic}
        {room}
        point={menu.point}
        seenId={menu.seenId}
        port={actions.threadMenu}
        {vb}
        onclose={closeMenu}
        onrename={startRename}
      />{/if}{/if}{/key}
{#if renaming.id && actions.threadMenu?.rename}<ThreadRenameDialog
    bind:open={renameOpen}
    title={renaming.title}
    t={vb.t}
    onsave={saveTitle}
  />{/if}
