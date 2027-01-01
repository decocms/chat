import type { RoomSearchResult } from "../../../../shared/schemas";
import { searchActive, type SearchFilter } from "../../chat/roomSearch";
import { serverHits, type Hit } from "./hits";

/** A word typed after another one waits this long before the server hears it. */
const TYPING_MS = 300;
export type SearchRequest = (
  filter: SearchFilter & { before?: number },
  signal: AbortSignal,
) => Promise<RoomSearchResult>;

/** The server's pages for the sidebar's search, newest first. A new search or another room starts again. */
export function createInboxPages(
  filter: () => SearchFilter,
  props: () => { room: { id: string }; search?: SearchRequest },
) {
  let hits = $state.raw<Hit[]>([]),
    loading = $state.raw(false),
    more = $state.raw(false),
    failure = $state.raw<{ before?: number } | null>(null);
  let current: AbortSignal | undefined;

  async function load(
    next: SearchFilter,
    signal: AbortSignal,
    before?: number,
  ) {
    const { search } = props();
    if (!search) return;
    loading = true;
    failure = null;
    try {
      const page = await search({ ...next, before }, signal);
      if (signal.aborted) return;
      const found = serverHits(page);
      hits = before ? [...hits, ...found] : found;
      more = page.more && found.length > 0;
    } catch {
      if (!signal.aborted) failure = { before };
    } finally {
      if (!signal.aborted) loading = false;
    }
  }
  // One value each: the room is a new object at each of its events, and that alone must not search again.
  const text = $derived(filter().text),
    person = $derived(filter().person),
    roomId = $derived(props().room.id),
    canSearch = $derived(!!props().search);
  $effect(() => {
    const next = { text, person };
    void roomId;
    const enabled = canSearch && searchActive(next);
    hits = [];
    more = false;
    failure = null;
    loading = enabled;
    if (!enabled) return;
    const pending = new AbortController();
    current = pending.signal;
    const timer = setTimeout(() => void load(next, pending.signal), TYPING_MS);
    return () => {
      clearTimeout(timer);
      pending.abort();
      current = undefined;
    };
  });
  return {
    get hits() {
      return hits;
    },
    get loading() {
      return loading;
    },
    /** The server has older pages. */
    get more() {
      return more;
    },
    get failed() {
      return !!failure;
    },
    showMore() {
      if (loading || !current || !more) return;
      void load(filter(), current, Math.min(...hits.map((hit) => hit.id)));
    },
    /** The page that failed, the first or the next one. */
    retry() {
      if (loading || !current || !failure) return;
      void load(filter(), current, failure.before);
    },
  };
}
