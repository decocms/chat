<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import { messageCount, treeFiles } from "./model";
  import { followsThread } from "./inbox";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import ThreadMenu from "./ThreadMenu.svelte";
  import ThreadRenameDialog from "./ThreadRenameDialog.svelte";
  import { canRenameThread } from "./threadActions";
  import { localTimes } from "../chat/time";
  import { canKillThread } from "../../../shared/threadKill";
  import { broadcastCardState, doneLabel, dueLabel } from "../broadcasts/model";
  import { cn } from "../../lib/studio/utils";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  let {
    room,
    messageId,
    actions,
    vb,
  }: { room: Room; messageId: number; actions: ChatActions; vb: ChatBridge } =
    $props();
  // The card whose rename dialog is open (ThreadMenu's "Renomear thread": a DM's threads have only their cards).
  let renameOpen = $state(false),
    renaming = $state({ id: "", title: "" });
  /** A broadcast's thread as its card shows it: done once the room says so, or at once after its recipient's click
   *  here (drawn until the room's copy confirms it). */
  const broadcastCard = (epic: Room["epics"][number]) => {
    const card = broadcastCardState(epic, room.me);
    return card && !card.done && drawnDone.has(epic.id)
      ? { ...card, done: true }
      : card;
  };
  /** A broadcast's thread (shared/broadcast.ts) says so on its card, with its due day and whether it is done: in a
   *  DM, this card under its first line is the way into the thread (a DM's sidebar lists no threads). */
  const broadcastLine = (epic: Room["epics"][number]) => {
    const card = broadcastCard(epic);
    if (!card) return "";
    const lang = vb.locale?.startsWith("en") ? "en" : "pt";
    return [
      vb.t("Comunicado"),
      card.due ? vb.t("prazo {date}", { date: dueLabel(card.due, lang) }) : "",
      card.done
        ? card.mode === "ack"
          ? vb.t("ciente")
          : vb.t("feito")
        : card.mine
          ? card.mode === "ack"
            ? vb.t("confirme que leu")
            : vb.t("marque quando terminar")
          : vb.t("pendente"),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  // "Marcar como feito" (or "Ciente") on the card, for its recipient: the same command as the button in the thread
  // (BroadcastCard.svelte), drawn done at once in every list (the room's thread edit and the state module's `done`). A
  // refused one rolls back with an error.
  const doneStore = $derived(actions.threadDone?.done);
  const drawnDone = $derived(
    ($doneStore ?? new Set<string>()) as ReadonlySet<string>,
  );
  let failed = $state<string | null>(null);
  async function markDone(id: string) {
    if (drawnDone.has(id) || !actions.threadDone) return;
    failed = null;
    if (!(await actions.threadDone.mark(id))) failed = id;
  }
  const epics = $derived(room.epics),
    messages = $derived(room.messages),
    counts = $derived(room.counts),
    countsAt = $derived(room.countsAt);
  const cards = $derived.by(() =>
    epics
      .filter((epic) => epic.from_msg === messageId)
      .map((epic) => {
        const replies = messages.filter(
          (message) => message.thread === epic.id,
        );
        return {
          epic,
          // A broadcast's thread has no owner: its sender's face.
          face: epic.broadcast?.sender ?? epic.owner,
          files: treeFiles({ epics, messages }, epic.id),
          last: replies[replies.length - 1],
          count: messageCount({ messages, counts, countsAt }, epic.id),
          // "N novas": only on a thread you follow (or where you were mentioned), the number of its unread line.
          news:
            vb.unreadIn && followsThread(room, epic) ? vb.unreadIn(epic.id) : 0,
        };
      }),
  );
  // A card's menu (ThreadMenu): a right-click, a long press or Shift+F10 on the card, like a thread row in the sidebar.
  let menu = $state<{ id: string; point: MenuPoint; seenId: number } | null>(
    null,
  );
  const menuEpic = $derived(
    menu ? epics.find((epic) => epic.id === menu!.id) : undefined,
  );
  const openMenu =
    (id: string, seenId: number) =>
    (trigger: HTMLElement, point?: MenuPoint) => {
      const box = trigger.getBoundingClientRect();
      menu = {
        id,
        seenId,
        point: point ?? { x: box.left + 12, y: box.bottom },
      };
    };
</script>

{#each cards as { epic, face, files, last, count, news } (epic.id)}
  {@const card = epic.broadcast ? broadcastCard(epic) : null}
  {@const doneButton = !!card?.mine && !card.done}
  <div
    class="relative mt-2 w-full"
    use:roomMenuTrigger={actions.threadMenu
      ? openMenu(epic.id, last?.id ?? 0)
      : undefined}
  >
    <Button
      variant="outline"
      data-thread-card={epic.id}
      data-thread-card-state={card ? (card.done ? "done" : "open") : undefined}
      class={cn(
        "h-auto w-full justify-start gap-3 rounded-xl p-3 text-left font-normal whitespace-normal select-none",
        doneButton && "pb-12",
      )}
      onclick={(event) => {
        if (
          event.currentTarget.isConnected &&
          room.epics.some((item) => item.id === epic.id)
        )
          actions.navigateRich?.({ kind: "thread", id: epic.id });
      }}
    >
      <Avatar
        subject={{
          kind: "person",
          email: face,
          version: face ? vb.avatarVersion(face) : undefined,
        }}
        size="sm"
      />
      <span class="min-w-0 flex-1"
        ><span class="flex items-start gap-2"
          ><strong class="min-w-0 flex-1 font-medium wrap-anywhere"
            >{epic.title}</strong
          >{#if news > 0}<Badge
              variant="lime"
              size="sm"
              data-thread-card-news={news}
              class="mt-px text-brand-lime-text"
              >{news === 1
                ? vb.t("1 nova")
                : vb.t("{n} novas", { n: news })}</Badge
            >{/if}</span
        >{#if epic.broadcast}<small
            data-thread-card-broadcast
            class="block text-xs text-muted-foreground"
            >{broadcastLine(epic)}</small
          >{/if}<small class="block text-xs text-muted-foreground"
          >{epic.done && !epic.broadcast
            ? `✓ ${vb.t("concluído")} · `
            : ""}{epic.tasks.length && !epic.broadcast
            ? `${vb.t("{d}/{n} tarefas", { d: epic.tasks.filter((task) => task.status === "done").length, n: epic.tasks.length })} · `
            : ""}{count === 1
            ? vb.t("1 resposta")
            : vb.t("{n} respostas", { n: count })}{last
            ? ` · ${vb.ago(last.ts) === vb.t("agora") ? vb.t("agora") : vb.t("última há {ago}", { ago: vb.ago(last.ts) })}`
            : ""}</small
        ></span
      ><Icon icon="arrow-right" class="text-muted-foreground" />
    </Button>
    <!-- Beside the card's button, not in it (a button holds no button), over the room it leaves at its foot. -->
    {#if card && doneButton}<Button
        size="sm"
        data-thread-card-done={epic.id}
        class="absolute bottom-3 left-14"
        onclick={() => markDone(epic.id)}
        ><Icon icon="check" />{doneLabel(card.mode, vb.t)}</Button
      >{/if}
  </div>
  {#if failed === epic.id}<p
      role="alert"
      class="m-0 mt-1 text-xs text-destructive-text"
    >
      {vb.t("Não deu para marcar como feita.")}
    </p>{/if}
  {#if files.length}<div class="flex flex-wrap gap-2 py-2">
      {#each files.slice(0, 6) as file (file.name)}<a
          href={`/api/books/${encodeURIComponent(room.id)}/files/${encodeURIComponent(file.id)}`}
          target="_blank"
          rel="noopener noreferrer"
          title={file.name}
          class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-card px-2.5 text-xs text-foreground no-underline shadow-edge hover:bg-accent"
          onclick={(event) => {
            if (
              !event.currentTarget.isConnected ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey ||
              !actions.openFileReference
            )
              return;
            event.preventDefault();
            actions.openFileReference({
              roomId: room.id,
              id: file.id,
              name: file.name,
            });
          }}
          ><Icon icon="file-02" size={14} /><span class="truncate"
            >{file.name}</span
          >{#if file.n > 1}<small>v{file.n}</small>{/if}</a
        >{/each}{#if files.length > 6}<small
          class="text-xs text-muted-foreground">+{files.length - 6}</small
        >{/if}
    </div>{/if}
{/each}
{#key menu}{#if menu && menuEpic && actions.threadMenu}{@const epic =
      menuEpic}{@const port = actions.threadMenu}{@const seenId =
      menu.seenId}<ThreadMenu
      {epic}
      point={menu.point}
      t={vb.t}
      onclose={() => (menu = null)}
      oncopy={() => {
        const id = epic.id;
        port.copy(id);
      }}
      onrename={port.rename && canRenameThread(room, epic.id)
        ? () => {
            renaming = { id: epic.id, title: localTimes(epic.title) };
            renameOpen = true;
          }
        : undefined}
      unread={port.unread?.(epic.id) ?? false}
      onread={port.markRead
        ? (read) => port.markRead?.(epic.id, read)
        : undefined}
      ondismiss={!epic.done &&
      room.members.includes(room.me) &&
      !room.dismissedThreads?.includes(epic.id)
        ? () => port.dismiss(epic.id, seenId)
        : undefined}
      onkill={canKillThread(epic, room.me)
        ? () => {
            const id = epic.id;
            port.kill(id);
          }
        : undefined}
    />{/if}{/key}
{#if renaming.id && actions.threadMenu?.rename}{@const id =
    renaming.id}{@const save = actions.threadMenu.rename}<ThreadRenameDialog
    bind:open={renameOpen}
    title={renaming.title}
    t={vb.t}
    onsave={(title) => save(id, title)}
  />{/if}
