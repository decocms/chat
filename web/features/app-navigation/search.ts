import { issueOf } from "../snackbar/errors";
import { get, writable } from "svelte/store";
import type { SearchResult } from "../../../shared/schemas";
import type { PersonalSession } from "../home/personal";
import {
  searchRooms,
  messageTarget,
  epicTarget,
  targetHref,
  type RoomTarget,
  type RoomSummary,
  fold,
} from "../home/model";
import { authClock, createAuthOwner, type AuthClock } from "../auth/owner";
import { APP_ORIGINS, appLink } from "../../../shared/inline/urls";
import { applicationRoute } from "./router";
import type { RecentPlace } from "../navigation/recent";
/** How many recent places the dialog lists before anything is typed. */
export const RECENT_PLACES = 3;
/** A pasted link to a room of this app (on its origins or on the page's `origin`, with or without the scheme), as the
 *  place the router opens for it. null for other text: that is a search. */
export function linkTarget(query: string, origin: string): RoomTarget | null {
  const text = query.trim();
  if (!text || /\s/.test(text)) return null;
  const hrefs = /^https?:\/\//i.test(text)
    ? [text]
    : [`${origin.split("//")[0]}//${text}`, `https://${text}`];
  for (const href of hrefs) {
    if (!URL.canParse(href)) continue;
    const url = new URL(href);
    // appLink says whose the link is (origin and room path); the router reads the rest (thread, message, file, doc, app).
    if (!appLink(url.origin + url.pathname, origin)) continue;
    const route = applicationRoute(url.href);
    if (route.kind === "room") return route.target;
  }
  return null;
}
/** Your rooms among `only` whose name has the query, in the order of `only` (the rail's), all of them (no cap). */
export function onlyRooms(
  books: readonly RoomSummary[],
  query: string,
  only: readonly string[],
): RoomSummary[] {
  const byId = new Map(books.map((room) => [room.id, room]));
  return only.flatMap((id) => {
    const room = byId.get(id);
    return room && fold(room.title ?? "").includes(fold(query.trim()))
      ? [room]
      : [];
  });
}
export function createSearchSession(
  personal: PersonalSession,
  navigate: (target: RoomTarget) => void,
  clock: AuthClock = authClock,
  /** The page's origin: a link on it is the app's too (a preview, local development). */
  origin: () => string = () => globalThis.location?.origin ?? APP_ORIGINS[0]!,
  /** The places you had on screen last, newest first, without the one on screen now. */
  recent: () => readonly RecentPlace[] = () => [],
) {
  const state = writable({
    open: false,
    /** Open in place, as the phone home's search field (HomeSearch): no dialog (presentation.ts). */
    inline: false,
    query: "",
    selected: 0,
    /** The recent places, as they were when the dialog opened: they show while nothing is typed. */
    recent: [] as readonly RecentPlace[],
    /** Only these rooms (the rail's "Outras salas (N)"): no recent places, threads or messages. null = everything. */
    only: null as readonly string[] | null,
    result: null as SearchResult | null,
    loading: false,
    error: "",
  });
  let owner = createAuthOwner(clock),
    timer: unknown | null = null,
    active = true;
  const cancel = () => {
    if (timer !== null) clock.cancel(timer);
    timer = null;
    owner.cancel();
  };
  let identityRevision = get(personal.state).identityRevision;
  const stopIdentity = personal.state.subscribe((value) => {
    if (value.identityRevision === identityRevision) return;
    identityRevision = value.identityRevision;
    cancel();
    owner.dispose();
    state.set({
      open: false,
      inline: false,
      query: "",
      selected: 0,
      recent: [],
      only: null,
      result: null,
      loading: false,
      error: "",
    });
  });
  const link = (query = get(state).query) => linkTarget(query, origin());
  const hidden = () =>
    new Set(
      (get(personal.state).me?.books ?? [])
        .filter((room) => room.private)
        .map((room) => room.id),
    );
  const targets = (): RoomTarget[] => {
    const s = get(state),
      me = get(personal.state).me,
      pasted = link(s.query);
    // A pasted link is the one row: the room may not be in your list, and its text is not searched.
    if (pasted) return [pasted];
    if (s.only)
      return onlyRooms(me?.books ?? [], s.query, s.only).map((room) => ({
        roomId: room.id,
      }));
    return [
      ...(s.query.trim() ? [] : s.recent).map(
        ({ roomId, thread }): RoomTarget => ({ roomId, thread }),
      ),
      ...searchRooms(me?.books ?? [], s.query).map((room) => ({
        roomId: room.id,
      })),
      ...(s.result?.epics ?? []).map(epicTarget),
      ...(s.result?.messages ?? []).map(messageTarget),
    ];
  };
  return {
    state,
    targets,
    link,
    /** Opens Search: the Cmd+K dialog, or `inline` in the phone home's field (no dialog). */
    open(inline = false, only: readonly string[] | null = null) {
      if (!active) return;
      cancel();
      owner.dispose();
      owner = createAuthOwner(clock);
      state.set({
        open: true,
        inline,
        query: "",
        selected: 0,
        // A Sala privada (shared/privateRoom.ts) is not in Search: not among the recent places either.
        recent: only
          ? []
          : recent()
              .filter((place) => !hidden().has(place.roomId))
              .slice(0, RECENT_PLACES),
        only,
        result: null,
        loading: false,
        error: "",
      });
    },
    close() {
      cancel();
      owner.dispose();
      state.update((s) => ({ ...s, open: false, loading: false }));
    },
    /** The closed search in place again, with the results it had for these words. False: it does not have them. */
    reopen(query: string) {
      const last = get(state);
      if (!active || last.open || last.only) return false;
      if (last.query !== query || !last.result) return false;
      cancel();
      owner.dispose();
      owner = createAuthOwner(clock);
      state.set({ ...last, open: true, inline: true, error: "" });
      return true;
    },
    edit(query: string) {
      const current = get(state);
      if (!active || !current.open) return;
      const submitted = query.trim(),
        searches = submitted.length >= 2 && !link(query) && !current.only;
      // Only reuse a request already sent. Keep the typed text for local
      // matches, the original deadline, and normal retries after completion.
      if (
        searches &&
        current.loading &&
        timer === null &&
        current.query.trim() === submitted
      ) {
        state.set({ ...current, query, selected: 0 });
        return;
      }
      cancel();
      state.update((s) => ({
        ...s,
        query,
        selected: 0,
        result: null,
        loading: searches,
        error: "",
      }));
      if (!searches) return;
      timer = clock.schedule(() => {
        timer = null;
        void owner.run(
          (signal) => personal.api.search(submitted, signal),
          (result) =>
            state.update((s) => ({
              ...s,
              result,
              loading: false,
              selected: 0,
            })),
          (error) =>
            state.update((s) => ({
              ...s,
              loading: false,
              error: issueOf(error, "network"),
            })),
        );
      }, 250);
    },
    move(delta: number) {
      const count = targets().length;
      if (count)
        state.update((s) => ({
          ...s,
          selected: (s.selected + delta + count) % count,
        }));
    },
    select(index: number) {
      if (index >= 0 && index < targets().length)
        state.update((s) => ({ ...s, selected: index }));
    },
    activateTarget(target: RoomTarget) {
      if (
        !active ||
        !get(state).open ||
        !targets().some((current) => targetHref(current) === targetHref(target))
      )
        return;
      // A phone's slide takes its picture of the results first; the route change then closes the search (syncPath).
      if (!get(state).inline) this.close();
      navigate(target);
    },
    activate(index = get(state).selected) {
      const target = targets()[index];
      if (target) this.activateTarget(target);
    },
    dispose() {
      stopIdentity();
      active = false;
      cancel();
      owner.dispose();
    },
  };
}
export type SearchSession = ReturnType<typeof createSearchSession>;
