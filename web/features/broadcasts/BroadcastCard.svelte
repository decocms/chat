<script lang="ts">
  // A broadcast's thread (shared/broadcast.ts), under its first line: what the sender asks and when, and, for its
  // recipient, the one button ("Marcar como feito" or "Ciente") that closes the task and the thread. It reads the
  // thread's own `broadcast` (mode, due, sender), not the recipient's c wait, so it still says what it is once done.
  // Writing in the thread again opens it again, as any thread: the button comes back.
  import type { Room } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { classify } from "../optimistic";
  import { broadcastCardState, doneLabel, dueLabel } from "./model";
  let {
    room,
    thread,
    actions,
    vb,
  }: {
    room: Room;
    thread: string;
    actions: Pick<ChatActions, "request">;
    vb: Pick<ChatBridge, "t" | "name" | "locale">;
  } = $props();
  const epic = $derived(room.epics.find((e) => e.id === thread));
  const card = $derived(epic ? broadcastCardState(epic, room.me) : null);
  const lang = $derived<"pt" | "en">(vb.locale?.startsWith("en") ? "en" : "pt");
  let busy = $state(false),
    failed = $state(false);
  async function done() {
    if (busy || !card?.mine || card.done) return;
    busy = true;
    failed = false;
    const answer = await actions.request({
      t: "epic.status",
      id: thread,
      status: "done",
      via: "broadcast",
    });
    busy = false;
    if (classify(answer) === "refused") failed = true;
  }
</script>

{#if card}<div
    data-broadcast-card={card.done ? "done" : "open"}
    data-broadcast-mode={card.mode}
    class="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-3 py-2.5 text-sm"
  >
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="font-medium"
        >{card.mine
          ? vb.t("Para você")
          : card.recipient
            ? vb.t("Para {name}", { name: vb.name(card.recipient) })
            : vb.t("Comunicado")}</span
      ><span class="text-xs text-muted-foreground"
        >{[
          card.due
            ? vb.t("prazo {date}", { date: dueLabel(card.due, lang) })
            : "",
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
          .join(" · ")}</span
      >
    </span>
    {#if card.done}<span
        class="flex items-center gap-1 text-xs text-muted-foreground"
        data-broadcast-done
        ><Icon icon="check-circle" size={14} />{card.mode === "ack"
          ? vb.t("Ciente")
          : vb.t("Feito")}</span
      >{:else if card.mine}<Button
        size="sm"
        data-broadcast-done-button
        disabled={busy}
        aria-busy={busy || undefined}
        onclick={done}><Icon icon="check" />{doneLabel(card.mode, vb.t)}</Button
      >{/if}
    {#if failed}<p
        role="alert"
        class="m-0 w-full text-xs text-destructive-text"
      >
        {vb.t("Resposta não enviada.")}
      </p>{/if}
  </div>{/if}
