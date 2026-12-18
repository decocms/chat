<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import { messageCount, treeFiles } from "./model";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import ThreadMenu from "./ThreadMenu.svelte";
  import { canKillThread } from "../../../shared/threadKill";
  import { broadcastCardState, dueLabel } from "../broadcasts/model";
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
  /** A broadcast's thread (shared/broadcast.ts) says so on its card, with its due day and whether it is done: in a
   *  DM, this card under its first line is the way into the thread (a DM's sidebar lists no threads). */
  const broadcastLine = (epic: Room["epics"][number]) => {
    const card = broadcastCardState(epic, room.me);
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

{#each cards as { epic, face, files, last, count } (epic.id)}
  <div
    class="contents"
    use:roomMenuTrigger={actions.threadMenu
      ? openMenu(epic.id, last?.id ?? 0)
      : undefined}
  >
    <Button
      variant="outline"
      data-thread-card={epic.id}
      class="mt-2 h-auto w-full justify-start gap-3 rounded-xl p-3 text-left font-normal whitespace-normal select-none"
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
        ><strong class="block font-medium wrap-anywhere">{epic.title}</strong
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
  </div>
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
