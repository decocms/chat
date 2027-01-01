import type { BroadcastPreviewResult } from "../../../shared/schemas";
import { errorText } from "../snackbar/errors";
import type { BroadcastApi } from "./api";
import type { BroadcastDraft, BroadcastScreen } from "./draft.svelte";
import { audienceBody, type Copy } from "./model";

/** Who gets the broadcast, as the server resolves "Para" (POST /api/broadcasts/preview), 300 ms after each pick. */
export function createBroadcastPreview(
  screen: BroadcastScreen<{ api: BroadcastApi; t: Copy }>,
  draft: BroadcastDraft,
) {
  let result = $state.raw<BroadcastPreviewResult | null>(null);
  let error = $state.raw("");
  let busy = $state.raw(false);
  const audienceKey = $derived(JSON.stringify(audienceBody(draft.audience)));
  $effect(() => {
    const key = audienceKey;
    if (!screen.open) return;
    if (draft.empty) {
      result = null;
      error = "";
      busy = false;
      return;
    }
    const ask = new AbortController();
    busy = true;
    const timer = setTimeout(() => {
      screen.api
        .preview(JSON.parse(key), ask.signal)
        .then((r) => {
          result = r;
          error = "";
        })
        .catch((e: unknown) => {
          if (ask.signal.aborted) return;
          result = null;
          // Never the server's text (snackbar/errors.ts): the code's sentence, else the action's.
          error = screen.t(errorText(e, "Não deu para ver quem recebe."));
        })
        .finally(() => {
          if (!ask.signal.aborted) busy = false;
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  });
  return {
    get result() {
      return result;
    },
    get error() {
      return error;
    },
    get busy() {
      return busy;
    },
    get count() {
      return result?.count ?? 0;
    },
    /** More people than one broadcast can have. */
    get over() {
      return !!result?.over;
    },
    clear() {
      result = null;
      error = "";
    },
  };
}

export type BroadcastPreview = ReturnType<typeof createBroadcastPreview>;
