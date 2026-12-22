<script lang="ts">
  import { errorText } from "../snackbar/errors";
  // "Ver todos" of a broadcast's tracking card (BroadcastTracker): one row per person with their face, name, state and
  // time, and their last reply. Filters Pendentes, Feitos, Com resposta (and "Fora da conta" when anyone was dismissed
  // or not delivered). A row opens the person's thread in your DM with them. "Dispensar" takes one person out of the
  // count, with "Desfazer". It reads GET /api/broadcasts/:id when it opens and again each time the card changes (its
  // `rev`), so it follows the people's state without a reload.
  import { untrack, type Snippet } from "svelte";
  import type { BroadcastTrack } from "../../../shared/broadcast";
  import type { BroadcastResult } from "../../../shared/schemas";
  import Avatar from "../../lib/components/Avatar.svelte";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { navRow } from "../../lib/components/navRow";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { BroadcastApi } from "./api";
  import {
    dueLabel,
    filterCounts,
    firstFilter,
    inFilter,
    nudgeCount,
    recipientState,
    whenLabel,
    type Copy,
    type TrackFilter,
  } from "./model";

  let {
    open = $bindable(false),
    track,
    api,
    t,
    lang,
    onopen,
    footer,
  }: {
    open?: boolean;
    track: BroadcastTrack;
    api: BroadcastApi;
    t: Copy;
    lang: "pt" | "en";
    /** A row: the person's thread in your DM with them. */
    onopen: (row: { book: string; thread: string }) => void;
    /** "Lembrar pendentes" and "Encerrar", the same as the card's, with how many the reminder reaches. */
    footer: Snippet<[boolean, number]>;
  } = $props();

  let detail = $state<BroadcastResult | null>(null),
    loadError = $state(""),
    loading = $state(false);
  let filter = $state<TrackFilter | null>(null);
  const when = (ts: number) => whenLabel(ts, lang);
  /** Never the server's text (snackbar/errors.ts): the code's sentence, else the action's. */
  const failure = (e: unknown, action: string) => t(errorText(e, action));

  // Read on open (with its event) and again on each change of the card (rev) while open.
  let opened = false;
  $effect(() => {
    const id = track.id;
    void track.rev;
    if (!open) {
      opened = false;
      return;
    }
    const first = !opened;
    opened = true;
    const ask = new AbortController();
    loading = untrack(() => !detail || detail.broadcast.id !== id);
    api
      .get(id, ask.signal, first ? "panel" : undefined)
      .then((r) => {
        detail = r;
        loadError = "";
      })
      .catch((e: unknown) => {
        if (!ask.signal.aborted)
          loadError = failure(e, "Não deu para carregar o comunicado.");
      })
      .finally(() => {
        if (!ask.signal.aborted) loading = false;
      });
    return () => ask.abort();
  });
  const rows = $derived(
    detail?.broadcast.id === track.id ? detail.recipients : [],
  );
  const counts = $derived(filterCounts(rows));
  const shown = $derived<TrackFilter>(filter ?? firstFilter(counts));
  const list = $derived(rows.filter((r) => inFilter(r, shown)));
  const labels: Record<TrackFilter, string> = $derived({
    pending: t("Pendentes"),
    done: track.mode === "ack" ? t("Cientes") : t("Feitos"),
    replied: t("Com resposta"),
    out: t("Fora da conta"),
  });

  // "Dispensar" (and "Desfazer"): the row changes at once; the card follows from the server.
  let busy = $state<string | null>(null),
    undo = $state<{ email: string; name: string } | null>(null),
    rowError = $state("");
  async function dismiss(email: string, name: string, back: boolean) {
    if (busy) return;
    busy = email;
    rowError = "";
    try {
      await api.dismiss(track.id, email, back, AbortSignal.timeout(15_000));
      if (detail)
        detail = {
          ...detail,
          recipients: detail.recipients.map((r) =>
            r.email !== email
              ? r
              : {
                  ...r,
                  status: back
                    ? r.done_at
                      ? "done"
                      : r.book_id
                        ? "pending"
                        : "queued"
                    : "dismissed",
                },
          ),
        };
      undo = back ? null : { email, name };
    } catch (e) {
      rowError = failure(e, "Não deu para mudar esta pessoa.");
    } finally {
      busy = null;
    }
  }
  $effect(() => {
    if (!open) {
      undo = null;
      rowError = "";
      filter = null;
    }
  });
  const row = navRow({ variant: "list", class: "min-w-0 flex-1 py-1.5" });
</script>

<TitledDialog
  bind:open
  title={t("Comunicado: {title}", { title: track.title })}
  description={[
    track.total === 1 ? t("1 pessoa") : t("{n} pessoas", { n: track.total }),
    track.due ? t("prazo {date}", { date: dueLabel(track.due, lang) }) : "",
    t("enviado {when}", { when: when(track.created_at) }),
  ]
    .filter(Boolean)
    .join(" · ")}
  closeLabel={t("Fechar")}
  class="gap-3 md:max-w-xl"
>
  <div data-broadcast-panel={track.id} class="flex min-h-0 flex-col gap-3">
    <div
      role="tablist"
      aria-label={t("Filtrar pessoas")}
      class="flex flex-wrap items-center gap-1 max-md:gap-2"
    >
      {#each ["pending", "done", "replied", "out"] as const as f (f)}{#if f !== "out" || counts.out}<FilterChip
            active={shown === f}
            data-broadcast-filter={f}
            onclick={() => (filter = f)}
            >{labels[f]}
            <span class="ml-1 tabular-nums">{counts[f]}</span></FilterChip
          >{/if}{/each}
    </div>

    {#if loading && !detail}<p
        class="m-0 flex items-center gap-2 py-6 text-sm text-muted-foreground"
      >
        <Spinner size="sm" />{t("Carregando…")}
      </p>{:else if loadError && !detail}<p
        role="alert"
        class="m-0 py-6 text-sm text-destructive-text"
      >
        {loadError}
      </p>{:else if !list.length}<p
        data-broadcast-empty
        class="m-0 py-6 text-center text-sm text-muted-foreground"
      >
        {shown === "pending"
          ? t("Ninguém pendente.")
          : shown === "done"
            ? t("Ninguém marcou ainda.")
            : shown === "replied"
              ? t("Ninguém respondeu ainda.")
              : t("Ninguém fora da conta.")}
      </p>{:else}<ul
        data-broadcast-people
        class="m-0 flex max-h-96 list-none flex-col gap-0.5 overflow-y-auto p-0"
      >
        {#each list as person (person.email)}{@const name =
            person.name || person.email}
          <li
            data-broadcast-person={person.email}
            data-broadcast-status={person.status}
            class="flex min-w-0 items-center gap-1"
          >
            <button
              type="button"
              class={row}
              disabled={!person.book_id || !person.thread}
              onclick={() => {
                if (person.book_id && person.thread)
                  onopen({ book: person.book_id, thread: person.thread });
              }}
              ><Avatar
                subject={{
                  kind: "person",
                  email: person.email,
                  version: person.avatar,
                }}
                size="sm"
              /><span class="flex min-w-0 flex-1 flex-col"
                ><span class="truncate text-sm font-medium">{name}</span><span
                  class="truncate text-xs text-muted-foreground"
                  >{recipientState(person, track.mode, t, when)}</span
                >{#if person.last_reply}<span
                    data-broadcast-reply
                    class="truncate text-xs text-foreground"
                    ><Icon
                      icon="corner-down-right"
                      size={12}
                      class="mr-1 inline text-muted-foreground"
                    />“{person.last_reply}”</span
                  >{/if}</span
              ></button
            >{#if !detail?.broadcast.closed_at && (person.status === "pending" || person.status === "queued")}<IconButton
                size="icon-xs"
                variant="ghost"
                data-broadcast-dismiss={person.email}
                disabled={busy === person.email}
                label={t("Dispensar {name}", { name })}
                onclick={() => dismiss(person.email, name, false)}
                ><Icon icon="user-minus-01" /></IconButton
              >{:else if !detail?.broadcast.closed_at && person.status === "dismissed"}<Button
                variant="ghost"
                size="xs"
                data-broadcast-undismiss={person.email}
                disabled={busy === person.email}
                onclick={() => dismiss(person.email, name, true)}
                >{t("Trazer de volta")}</Button
              >{/if}
          </li>{/each}
      </ul>{/if}

    {#if undo}<p
        role="status"
        data-broadcast-dismissed={undo.email}
        class="m-0 flex flex-wrap items-center gap-x-2 rounded-control bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground"
      >
        {t("{name} saiu da conta: sem lembrete e sem pendência.", {
          name: undo.name,
        })}<Button
          variant="link"
          size="xs"
          data-broadcast-dismiss-undo
          class="h-auto p-0"
          onclick={() => undo && dismiss(undo.email, undo.name, true)}
          >{t("Desfazer")}</Button
        >
      </p>{/if}
    {#if rowError}<p role="alert" class="m-0 text-xs text-destructive-text">
        {rowError}
      </p>{/if}

    <div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
      {@render footer(
        true,
        nudgeCount(
          track.counts,
          detail?.broadcast.id === track.id ? rows : null,
        ),
      )}
    </div>
  </div>
</TitledDialog>
