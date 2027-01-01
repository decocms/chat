import type { RoomSearchResult } from "../../../../shared/schemas";
import { AUTH_REQUEST_TIMEOUT } from "../../auth/owner";
import { NO_SEARCH, searchActive, type SearchFilter } from "../roomSearch";
import { serverHits, type Hit } from "./hits";

/** A word typed after another one waits this long before the server hears it. */
const TYPING_MS = 300;
type Wanted = SearchFilter & { roomId: string; me: string };

/**
 * The server's pages of the room's history for one search, newest first. A new search, another room or another account
 * starts again; an answer of an older search changes nothing.
 */
export function createSearchPages(
  filter: () => SearchFilter,
  props: () => {
    roomId: string;
    me: string;
    search: (
      filter: SearchFilter & { before?: number },
      signal: AbortSignal,
    ) => Promise<RoomSearchResult>;
  },
) {
  let hits = $state.raw<Hit[]>([]),
    more = $state.raw(false),
    loading = $state.raw(false),
    paging = $state.raw(false),
    failed = $state.raw<{ before?: number } | null>(null),
    searched = $state.raw<SearchFilter>(NO_SEARCH);
  let timer: ReturnType<typeof setTimeout> | undefined,
    abort: AbortController | null = null,
    pending: (Wanted & { until: number }) | undefined;
  // One value each: the room is a new object at each of its events, and that alone must not search again.
  const words = $derived(filter().text),
    person = $derived(filter().person),
    room = $derived(props().roomId),
    account = $derived(props().me);
  /** The search that the page wants now, and for which room and account. */
  const wanted = () => ({
    text: words.trim(),
    person,
    roomId: room,
    me: account,
  });

  /** One page from the server, then `done` with it (null: it failed, the list keeps what it has), unless a newer
   *  search replaced this one. */
  function ask(
    next: SearchFilter,
    before: number | undefined,
    done: (result: RoomSearchResult | null) => void,
  ) {
    abort?.abort();
    const controller = new AbortController();
    abort = controller;
    props()
      .search(
        { text: next.text, person: next.person, before },
        controller.signal,
      )
      .then(
        (result) => !controller.signal.aborted && done(result),
        () => !controller.signal.aborted && done(null),
      );
  }
  function first(next: Wanted) {
    loading = true;
    failed = null;
    pending = {
      ...next,
      until: performance.now() + AUTH_REQUEST_TIMEOUT,
    };
    ask(next, undefined, (result) => {
      pending = undefined;
      loading = false;
      searched = next;
      if (!result) {
        failed = {};
        return;
      }
      hits = serverHits(result);
      more = result.more;
    });
  }
  /** Only share a first page already sent. Use global search's deadline so
   *  editing a stalled query can still retry it. */
  const isSent = (next: Wanted) =>
    !!pending &&
    pending.roomId === next.roomId &&
    pending.me === next.me &&
    pending.text === next.text &&
    pending.person === next.person &&
    performance.now() < pending.until;
  function stop() {
    clearTimeout(timer);
    abort?.abort();
  }
  $effect(() => {
    const next = wanted();
    if (isSent(next)) return;
    pending = undefined;
    stop();
    hits = [];
    more = false;
    paging = false;
    failed = null;
    const active = searchActive(next);
    loading = active;
    if (active) timer = setTimeout(() => first(next), TYPING_MS);
  });
  $effect(() => stop);

  /** "Mostrar mais": the next page. */
  function showMore() {
    if (paging || !hits.length) return;
    const before = Math.min(...hits.map((hit) => hit.id));
    paging = true;
    failed = null;
    ask(wanted(), before, (result) => {
      paging = false;
      if (!result) {
        failed = { before };
        return;
      }
      hits = [...hits, ...serverHits(result)];
      more = result.more;
    });
  }
  return {
    showMore,
    /** "Tentar de novo": the page that failed, the first or the next one. */
    retry() {
      if (failed?.before) showMore();
      else first(wanted());
    },
    get hits() {
      return hits;
    },
    /** The server has older pages. */
    get more() {
      return more;
    },
    /** The first page is on its way. */
    get loading() {
      return loading;
    },
    /** The next page is on its way. */
    get paging() {
      return paging;
    },
    get failed() {
      return !!failed;
    },
    /** The search of the server's last first page. */
    get searched() {
      return searched;
    },
  };
}
