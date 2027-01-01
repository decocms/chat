import type { MeResult } from "../../../shared/schemas";
import { contacts } from "../app-navigation/contacts";
import type { BroadcastApi } from "./api";
import type { BroadcastDraft, BroadcastScreen } from "./draft.svelte";
import {
  audienceRooms,
  domainsToAdd,
  peopleToAdd,
  roomsToAdd,
  type BroadcastPerson,
} from "./model";

/** What "Para" offers for the words typed: your company's domains, your rooms and people. */
export function createBroadcastSearch(
  screen: BroadcastScreen<{
    me: MeResult;
    api: BroadcastApi;
  }>,
  draft: BroadcastDraft,
) {
  let domains = $state.raw<string[]>([]);
  let found = $state.raw<BroadcastPerson[]>([]);
  const typed = $derived(draft.query.trim());
  const rooms = $derived(audienceRooms(screen.me));
  const known = $derived(contacts(screen.me));

  // Your company's domains, once per opening (the server counts it as the screen being opened, and from where).
  let domainsAsked = false;
  /** A room's menu opened the screen. */
  let fromRoom = false;
  $effect(() => {
    if (!screen.open || domainsAsked) return;
    domainsAsked = true;
    const ask = new AbortController();
    screen.api
      .domains(ask.signal, fromRoom ? "room" : undefined)
      .then((r) => (domains = r.domains))
      .catch(() => (domainsAsked = false));
    return () => ask.abort();
  });
  $effect(() => {
    if (!screen.open) domainsAsked = fromRoom = false;
  });

  // The server's people search, past the 200 of /api/me: 250 ms after the last key, two characters at least.
  $effect(() => {
    const q = typed;
    if (!screen.open || q.length < 2) {
      found = [];
      return;
    }
    const ask = new AbortController();
    const timer = setTimeout(() => {
      screen.api
        .people(q, ask.signal)
        .then((r) => {
          if (q === typed) found = r.people;
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  });

  const people = $derived(
    peopleToAdd(known, found, draft.audience, screen.me.email, typed),
  );
  const roomHits = $derived(roomsToAdd(rooms, draft.audience, typed));
  const domainHits = $derived(domainsToAdd(domains, draft.audience, typed));
  return {
    /** Call it before the first effect of the opening: the server counts where the screen was opened from. */
    openedFromRoom() {
      fromRoom = true;
    },
    get typed() {
      return typed;
    },
    /** The rooms that the audience can name. */
    get rooms() {
      return rooms;
    },
    get people() {
      return people;
    },
    get roomHits() {
      return roomHits;
    },
    get domainHits() {
      return domainHits;
    },
    get nothing() {
      return !people.length && !roomHits.length && !domainHits.length;
    },
  };
}

export type BroadcastSearch = ReturnType<typeof createBroadcastSearch>;
