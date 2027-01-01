import { untrack } from "svelte";
import type { BroadcastTrack } from "../../../shared/broadcast";
import type {
  BroadcastRecipient,
  BroadcastResult,
} from "../../../shared/schemas";
import { errorText } from "../snackbar/errors";
import type { BroadcastApi } from "./api";
import {
  filterCounts,
  filterOn,
  nudgeCount,
  peopleIn,
  withStatus,
  type Copy,
  type TrackFilter,
} from "./model";

const NOBODY: BroadcastRecipient[] = [];

/**
 * The people of one broadcast, for "Ver todos". It reads GET /api/broadcasts/:id when the panel opens and again each
 * time the card changes (its `rev`), so it follows the people's state without a reload.
 */
export function createBroadcastPeople(panel: {
  readonly open: boolean;
  readonly track: BroadcastTrack;
  readonly api: BroadcastApi;
  readonly t: Copy;
}) {
  let detail = $state.raw<BroadcastResult | null>(null);
  let loadError = $state.raw("");
  let loading = $state.raw(false);
  let filter = $state.raw<TrackFilter | null>(null);
  /** Never the server's text (snackbar/errors.ts): the code's sentence, else the action's. */
  const failure = (e: unknown, action: string) => panel.t(errorText(e, action));
  /** Nothing of this broadcast is on screen yet. */
  const isNew = () => !detail || detail.broadcast.id !== panel.track.id;

  // Read on open (with its event) and again on each change of the card (rev) while open.
  let opened = false;
  $effect(() => {
    const id = panel.track.id;
    void panel.track.rev;
    if (!panel.open) {
      opened = false;
      return;
    }
    const first = !opened;
    opened = true;
    const ask = new AbortController();
    loading = untrack(isNew);
    panel.api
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
    detail?.broadcast.id === panel.track.id ? detail.recipients : NOBODY,
  );
  const counts = $derived(filterCounts(rows));
  const shown = $derived(filterOn(rows, filter));
  const list = $derived(peopleIn(rows, shown));

  // "Dispensar" (and "Desfazer"): the row changes at once; the card follows from the server.
  let busy = $state.raw<string | null>(null);
  let undo = $state.raw<{ email: string; name: string } | null>(null);
  let rowError = $state.raw("");
  async function dismiss(email: string, name: string, back: boolean) {
    if (busy) return;
    busy = email;
    rowError = "";
    try {
      await panel.api.dismiss(
        panel.track.id,
        email,
        back,
        AbortSignal.timeout(15_000),
      );
      if (detail)
        detail = {
          ...detail,
          recipients: withStatus(detail.recipients, email, back),
        };
      undo = back ? null : { email, name };
    } catch (e) {
      rowError = failure(e, "Não deu para mudar esta pessoa.");
    } finally {
      busy = null;
    }
  }
  $effect(() => {
    if (!panel.open) {
      undo = null;
      rowError = "";
      filter = null;
    }
  });

  return {
    /** The people of the filter on screen. */
    get list() {
      return list;
    },
    get counts() {
      return counts;
    },
    get shown() {
      return shown;
    },
    /** The first read is on its way. */
    get loading() {
      return loading && !detail;
    },
    /** Why there is nothing to show: the first read failed. */
    get loadError() {
      return detail ? "" : loadError;
    },
    /** "Encerrar" was used: nobody goes out of the count, or back in it. */
    get closed() {
      return !!detail?.broadcast.closed_at;
    },
    /** The person whose change is on its way. */
    get busy() {
      return busy;
    },
    /** The last person taken out of the count, for "Desfazer". */
    get undo() {
      return undo;
    },
    get rowError() {
      return rowError;
    },
    /** How many people "Lembrar pendentes" reaches. */
    pending: () =>
      nudgeCount(
        panel.track.counts,
        detail?.broadcast.id === panel.track.id ? rows : null,
      ),
    show(next: TrackFilter) {
      filter = next;
    },
    dismiss,
  };
}

export type BroadcastPeople = ReturnType<typeof createBroadcastPeople>;
