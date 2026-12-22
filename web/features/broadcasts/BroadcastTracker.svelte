<script lang="ts">
  import { errorText } from "../snackbar/errors";
  // A broadcast's tracking card, on its first line in the sender's smart Inbox (shared/broadcast.ts BroadcastTrack,
  // Book.broadcastCard): how many did it, are pending, read it and replied, the due day, the first pending people, and
  // the actions in sight (AGENTS.md rule 14): "Ver todos" (BroadcastPanel), "Lembrar pendentes" (once in 24 h) and
  // "Encerrar". The server changes the card in place when a person's state changes, so it and an open "Ver todos"
  // follow without a reload.
  import type { Message } from "../../../shared/room";
  import type { BroadcastTrack } from "../../../shared/broadcast";
  import { nudgeNextAt, trackActive } from "../../../shared/broadcast";
  import type { ChatBridge } from "../../app/chatTypes";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Progress from "../../lib/studio/Progress.svelte";
  import { createBroadcastApi } from "./api";
  import BroadcastPanel from "./BroadcastPanel.svelte";
  import {
    dueLabel,
    nudgeCount,
    trackCountLabels,
    trackProgress,
    whenLabel,
  } from "./model";

  let {
    track,
    message,
    vb,
    open,
  }: {
    track: BroadcastTrack;
    message: Pick<Message, "id">;
    vb: Pick<ChatBridge, "t" | "locale">;
    /** Opens a person's thread in your DM with them (the smart Inbox's port). */
    open: (row: { book: string; thread: string }) => void;
  } = $props();
  const t = (pt: string, vars?: Record<string, string | number>) =>
    vb.t(pt, vars);
  const lang = $derived<"pt" | "en">(vb.locale?.startsWith("en") ? "en" : "pt");
  const api = createBroadcastApi();
  const c = $derived(track.counts);
  const active = $derived(trackActive(c));
  const labels = $derived(trackCountLabels(c, track.mode, t));
  const closed = $derived(!!track.closed_at);
  const when = (ts: number) => whenLabel(ts, lang);

  // "Lembrar pendentes": the server says when it works again (429 next_at); the card's nudged_at says it too.
  let now = $state(Date.now());
  let nudgeBusy = $state(false),
    nudgeAt = $state<number | null>(null),
    nudged = $state<number | null>(null),
    error = $state("");
  const nextAt = $derived(
    Math.max(nudgeAt ?? 0, nudgeNextAt(track.nudged_at, now) ?? 0) || null,
  );
  $effect(() => {
    if (!nextAt) return;
    const timer = setTimeout(
      () => (now = Date.now()),
      Math.min(60_000, Math.max(1000, nextAt - Date.now())),
    );
    return () => clearTimeout(timer);
  });
  /** Never the server's text (snackbar/errors.ts): the code's sentence, else the action's. */
  const failure = (e: unknown, action: string) => t(errorText(e, action));
  async function nudge(pending: number) {
    if (nudgeBusy || closed || nextAt || !pending) return;
    nudgeBusy = true;
    error = "";
    try {
      const out = await api.nudge(track.id, AbortSignal.timeout(15_000));
      if ("too_soon" in out) nudgeAt = out.too_soon || null;
      else {
        nudged = out.nudged;
        nudgeAt = out.next_at;
      }
      now = Date.now();
    } catch (e) {
      error = failure(e, "Não deu para lembrar quem falta.");
    } finally {
      nudgeBusy = false;
    }
  }

  // "Encerrar": a confirm first (the pending people lose the wait; their threads stay).
  let closing = $state(false),
    closeBusy = $state(false),
    closeError = $state("");
  async function close() {
    if (closeBusy) return;
    closeBusy = true;
    closeError = "";
    try {
      await api.close(track.id, AbortSignal.timeout(15_000));
      closing = false;
    } catch (e) {
      closeError = failure(e, "Não deu para encerrar o comunicado.");
    } finally {
      closeBusy = false;
    }
  }

  let panel = $state(false);
  const BOX =
    "flex max-w-[40rem] flex-col overflow-hidden rounded-surface border border-border bg-card font-sans text-sm";
</script>

<!-- "Lembrar pendentes" and "Encerrar", on the card and in "Ver todos". `pending`: who the reminder reaches ("Ver
     todos" counts its rows, which change at once on "Dispensar"). When it was sent, the line saying so goes under the
     buttons (basis-full, order-last), so "Encerrar" keeps its line. On a narrow card (a phone) "Lembrar" goes to a
     line of its own under "Ver todos" and "Encerrar". -->
{#snippet actions(inPanel: boolean, pending: number)}
  {#if !closed}<Button
      variant={inPanel ? "default" : "ghost"}
      size={inPanel ? "sm" : "xs"}
      data-broadcast-nudge
      class={inPanel ? undefined : "@max-sm:order-1"}
      disabled={nudgeBusy || !!nextAt || !pending}
      aria-busy={nudgeBusy || undefined}
      onclick={() => nudge(pending)}
      ><Icon icon="bell-01" />{pending === 1
        ? t("Lembrar 1 pendente")
        : t("Lembrar {n} pendentes", { n: pending })}</Button
    >{#if nextAt}<span
        data-broadcast-nudge-next
        class={[
          "order-last basis-full text-xs text-muted-foreground",
          !inPanel && "px-2 pb-0.5",
        ]}
        >{nudged !== null
          ? t("Lembrete enviado. De novo {when}", { when: when(nextAt) })
          : t("Lembrar de novo {when}", { when: when(nextAt) })}</span
      >{/if}<span class="flex-1"></span><Button
      variant="ghost"
      size={inPanel ? "sm" : "xs"}
      data-broadcast-close
      onclick={() => (closing = true)}
      ><Icon icon="stop-square" />{t("Encerrar")}</Button
    >{:else}<span
      data-broadcast-closed
      class="flex items-center gap-1 px-1 text-xs text-muted-foreground"
      ><Icon icon="stop-square" size={14} />{t("Encerrado {when}", {
        when: when(track.closed_at!),
      })}</span
    >{/if}
{/snippet}

<section
  data-broadcast-track={track.id}
  data-broadcast-message={message.id}
  aria-label={t("Comunicado: {title}", { title: track.title })}
  class={BOX}
>
  <p class="m-0 px-3 pt-3 text-xs text-muted-foreground">
    {[
      active === 1 ? t("1 pessoa") : t("{n} pessoas", { n: active }),
      track.due ? t("prazo {date}", { date: dueLabel(track.due, lang) }) : "",
      t("enviado {when}", { when: when(track.created_at) }),
    ]
      .filter(Boolean)
      .join(" · ")}
  </p>
  <div class="flex items-center gap-2 px-3 pt-2">
    <Progress
      class="min-w-0 flex-1"
      tone="dark"
      aria-hidden="true"
      value={trackProgress(c)}
    /><span data-broadcast-counts class="shrink-0 tabular-nums"
      ><b class="font-semibold">{labels.done}</b>
      · {labels.waiting}</span
    >
  </div>
  <p class="m-0 px-3 pt-1 text-xs text-muted-foreground tabular-nums">
    {[
      t("leram {n}", { n: c.read }),
      t("responderam {n}", { n: c.replied }),
      c.queued ? t("enviando {n}", { n: c.queued }) : "",
      c.failed ? t("não entregue {n}", { n: c.failed }) : "",
      c.dismissed ? t("dispensados {n}", { n: c.dismissed }) : "",
    ]
      .filter(Boolean)
      .join(" · ")}
  </p>
  {#if track.pending.length}<p
      data-broadcast-waiting
      class="m-0 truncate px-3 pt-2 text-sm"
    >
      <span class="text-muted-foreground">{t("Faltam")}:</span>
      {track.pending
        .map((p) => p.name?.trim() || p.email.split("@")[0])
        .join(", ")}{c.pending > track.pending.length
        ? ` +${c.pending - track.pending.length}`
        : ""}
    </p>{/if}
  <div
    class="@container mt-3 flex flex-wrap items-center gap-1 border-t border-border bg-muted/40 px-2 py-1.5"
  >
    <Button
      variant="ghost"
      size="xs"
      data-broadcast-all
      class="font-semibold"
      onclick={() => (panel = true)}
      ><Icon icon="users-01" />{t("Ver todos")}</Button
    >
    {@render actions(false, nudgeCount(c))}
  </div>
  {#if error}<p
      role="alert"
      class="m-0 px-3 pb-2 text-xs text-destructive-text"
    >
      {error}
    </p>{/if}
</section>

<BroadcastPanel
  bind:open={panel}
  {track}
  {api}
  {t}
  {lang}
  onopen={(row) => {
    panel = false;
    open(row);
  }}
  footer={actions}
/>

<ConfirmDialog
  open={closing}
  title={t("Encerrar o comunicado?")}
  description={t(
    "Ninguém mais recebe nem é lembrado, e os pendentes saem de “Esperam por você”. As threads continuam.",
  )}
  confirmLabel={t("Encerrar")}
  cancelLabel={t("Cancelar")}
  busy={closeBusy}
  error={closeError}
  onconfirm={close}
  onOpenChange={(value) => {
    if (!value) closing = false;
  }}
/>
