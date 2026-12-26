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
import { commandPicks, withSearchCommands, type CommandId } from "./commands";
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
  /** Runs a Cmd+K action after the search has closed. */
  command: (id: CommandId) => void = () => {},
  /** True while a thread (not main) is open: Cmd+K then lists the thread status actions. */
  thread: () => boolean = () => false,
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
  const showCommands = () => {
    const s = get(state);
    return s.open && !s.inline && !s.only && !link(s.query);
  };
  /** Groups of `targets()`, in the same order as searchRows (searchRows.ts). */
  const placeGroups = (): string[] => {
    const s = get(state),
      me = get(personal.state).me;
    if (link(s.query)) return ["link"];
    if (s.only) return targets().map(() => "rooms");
    const recent = s.query.trim() ? [] : s.recent;
    return [
      ...recent.map(() => "recent"),
      ...searchRooms(me?.books ?? [], s.query).map((room) =>
        room.dm ? "dms" : "rooms",
      ),
      ...(s.result?.epics ?? []).map(() => "epics"),
      ...(s.result?.messages ?? []).map(() => "messages"),
    ];
  };
  /** Search places plus the Cmd+K actions. `targets()` stays the places only. */
  const entries = (): SearchEntry[] => {
    const s = get(state),
      places = targets();
    if (!showCommands())
      return places.map((target) => ({ kind: "target" as const, target }));
    const picks = commandPicks(s.query, thread());
    if (!picks.length)
      return places.map((target) => ({ kind: "target" as const, target }));
    const groups = placeGroups();
    return withSearchCommands(
      places.map((target, index) => ({
        target,
        group: groups[index] ?? "rooms",
      })),
      picks,
      s.query,
      (item) => item.group,
    ).map((item) =>
      "id" in item
        ? { kind: "command" as const, id: item.id }
        : { kind: "target" as const, target: item.target },
    );
  };
  return {
    state,
    targets,
    entries,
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
        recent: only ? [] : recent().slice(0, RECENT_PLACES),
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
      const count = entries().length;
      if (count)
        state.update((s) => ({
          ...s,
          selected: (s.selected + delta + count) % count,
        }));
    },
    select(index: number) {
      if (index >= 0 && index < entries().length)
        state.update((s) => ({ ...s, selected: index }));
    },
    /** Closes Search, then runs the action. */
    activateCommand(id: CommandId) {
      if (
        !active ||
        !get(state).open ||
        !entries().some((entry) => entry.kind === "command" && entry.id === id)
      )
        return;
      this.close();
      command(id);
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
      const entry = entries()[index];
      if (!entry) return;
      if (entry.kind === "command") this.activateCommand(entry.id);
      else this.activateTarget(entry.target);
    },
    dispose() {
      stopIdentity();
      active = false;
      cancel();
      owner.dispose();
    },
  };
}
export type SearchEntry =
  { kind: "target"; target: RoomTarget } | { kind: "command"; id: CommandId };
export type SearchSession = ReturnType<typeof createSearchSession>;
