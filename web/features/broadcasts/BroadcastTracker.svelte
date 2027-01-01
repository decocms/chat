<script lang="ts">
  // A broadcast's tracking card, on its first line in the sender's smart Inbox (shared/broadcast.ts BroadcastTrack,
  // Book.broadcastCard): how many did it, are pending, read it and replied, the due day, the first pending people, and
  // the actions in sight (AGENTS.md rule 14): "Ver todos" (BroadcastPanel), "Lembrar pendentes" (once in 24 h) and
  // "Encerrar". The server changes the card in place when a person's state changes, so it and an open "Ver todos"
  // follow without a reload.
  import { trackActive, type BroadcastTrack } from "../../../shared/broadcast";
  import type { Message } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Progress from "../../lib/studio/Progress.svelte";
  import { createBroadcastApi } from "./api";
  import BroadcastPanel from "./BroadcastPanel.svelte";
  import {
    nudgeCount,
    trackCountLabels,
    trackProgress,
    whenLabel,
  } from "./model";
  import TrackActions from "./TrackActions.svelte";
  import { createTracking } from "./tracking.svelte";
  import { countsLine, pendingNames, trackLine, trackTitle } from "./words";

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
  const tracking = createTracking(() => track, api, t);
  const labels = $derived(trackCountLabels(track.counts, track.mode, t));
  const when = (ts: number) => whenLabel(ts, lang);
  let panel = $state(false);
  const openPanel = () => {
    panel = true;
  };
  const openPerson = (row: { book: string; thread: string }) => {
    panel = false;
    open(row);
  };
  const closingChange = (value: boolean) => {
    if (!value) tracking.cancelClose();
  };
</script>

{#snippet actions(inPanel: boolean, pending: number)}
  <TrackActions
    {tracking}
    closedAt={track.closed_at}
    {inPanel}
    {pending}
    {t}
    {when}
  />
{/snippet}

<section
  data-broadcast-track={track.id}
  data-broadcast-message={message.id}
  aria-label={trackTitle(track.title, t)}
  class="flex max-w-[40rem] flex-col overflow-hidden rounded-surface border border-border bg-card font-sans text-sm"
>
  <p class="m-0 px-3 pt-3 text-xs text-muted-foreground">
    {trackLine(track, trackActive(track.counts), lang, t, when)}
  </p>
  <div class="flex items-center gap-2 px-3 pt-2">
    <Progress
      class="min-w-0 flex-1"
      tone="dark"
      aria-hidden="true"
      value={trackProgress(track.counts)}
    /><span data-broadcast-counts class="shrink-0 tabular-nums"
      ><b class="font-semibold">{labels.done}</b>
      · {labels.waiting}</span
    >
  </div>
  <p class="m-0 px-3 pt-1 text-xs text-muted-foreground tabular-nums">
    {countsLine(track.counts, t)}
  </p>
  {#if track.pending.length}<p
      data-broadcast-waiting
      class="m-0 truncate px-3 pt-2 text-sm"
    >
      <span class="text-muted-foreground">{t("Faltam")}:</span>
      {pendingNames(track)}
    </p>{/if}
  <div
    class="@container mt-3 flex flex-wrap items-center gap-1 border-t border-border bg-muted/40 px-2 py-1.5"
  >
    <Button
      variant="ghost"
      size="xs"
      data-broadcast-all
      class="font-semibold"
      onclick={openPanel}><Icon icon="users-01" />{t("Ver todos")}</Button
    >
    {@render actions(false, nudgeCount(track.counts))}
  </div>
  {#if tracking.error}<p
      role="alert"
      class="m-0 px-3 pb-2 text-xs text-destructive-text"
    >
      {tracking.error}
    </p>{/if}
</section>

<BroadcastPanel
  bind:open={panel}
  {track}
  {api}
  {t}
  {lang}
  onopen={openPerson}
  footer={actions}
/>

<ConfirmDialog
  open={tracking.closing}
  title={t("Encerrar o comunicado?")}
  description={t(
    "Ninguém mais recebe nem é lembrado, e os pendentes saem de “Esperam por você”. As threads continuam.",
  )}
  confirmLabel={t("Encerrar")}
  cancelLabel={t("Cancelar")}
  busy={tracking.closeBusy}
  error={tracking.closeError}
  onconfirm={tracking.close}
  onOpenChange={closingChange}
/>
