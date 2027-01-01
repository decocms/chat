import type { BroadcastMode } from "../../../shared/broadcast";
import {
  audienceBody,
  audienceEmpty,
  emptyAudience,
  type BroadcastDraftAudience,
  type BroadcastPerson,
  type BroadcastRoom,
} from "./model";

/** What the create screen reads from its caller, always the value of now. */
export type BroadcastScreen<T> = { readonly open: boolean } & Readonly<T>;

/** The draft of "Novo comunicado". It stays while the dialog is closed, until it is sent. */
export function createBroadcastDraft() {
  let step = $state.raw<"audience" | "write">("audience");
  let audience = $state.raw<BroadcastDraftAudience>(emptyAudience());
  let title = $state.raw("");
  let body = $state.raw("");
  let mode = $state.raw<BroadcastMode>("done");
  let due = $state.raw<string | null>(null);
  let dueOpen = $state.raw(false);
  /** What is typed in "Para". */
  let query = $state.raw("");
  /** One id per draft: a retry of the same send gets the first broadcast (POST /api/broadcasts). */
  let clientId = crypto.randomUUID();
  const change = (patch: Partial<BroadcastDraftAudience>) => {
    audience = { ...audience, ...patch };
  };
  return {
    get step() {
      return step;
    },
    get audience() {
      return audience;
    },
    get title() {
      return title;
    },
    set title(next) {
      title = next;
    },
    get body() {
      return body;
    },
    set body(next) {
      body = next;
    },
    get mode() {
      return mode;
    },
    get due() {
      return due;
    },
    set due(next) {
      due = next;
    },
    get query() {
      return query;
    },
    set query(next) {
      query = next;
    },
    /** The calendar of the due day is open. */
    get dueOpen() {
      return dueOpen;
    },
    set dueOpen(next) {
      dueOpen = next;
    },
    /** Nobody is picked yet. */
    get empty() {
      return audienceEmpty(audience);
    },
    get written() {
      return !!title.trim() && !!body.trim();
    },
    choosePeople() {
      step = "audience";
    },
    write() {
      step = "write";
    },
    /** Feito or Ciente; another value is not a mode. */
    setMode(next: string) {
      if (next === "done" || next === "ack") mode = next;
    },
    clearQuery() {
      query = "";
    },
    addPerson(person: BroadcastPerson) {
      change({
        people: [...audience.people, person],
        exclude: audience.exclude.filter((email) => email !== person.email),
      });
    },
    addRoom(room: BroadcastRoom) {
      change({ rooms: [...audience.rooms, room] });
    },
    addDomain(domain: string) {
      change({ domains: [...audience.domains, domain] });
    },
    /** "Comunicado para a sala" (a room's menu): that room's chip joins the draft. */
    startInRoom(room: BroadcastRoom) {
      step = "audience";
      if (!audience.rooms.some((picked) => picked.id === room.id))
        change({ rooms: [...audience.rooms, room] });
    },
    /** Takes a chip of "Para" out. */
    remove(kind: "person" | "room" | "domain", id: string) {
      if (kind === "person")
        change({ people: audience.people.filter((p) => p.email !== id) });
      else if (kind === "room")
        change({ rooms: audience.rooms.filter((r) => r.id !== id) });
      else change({ domains: audience.domains.filter((d) => d !== id) });
    },
    removeLastPerson() {
      change({ people: audience.people.slice(0, -1) });
    },
    /** Takes one person out of the list ("Excluídos": removido por você). */
    exclude(email: string) {
      if (!audience.exclude.includes(email))
        change({ exclude: [...audience.exclude, email] });
    },
    restore(email: string) {
      change({ exclude: audience.exclude.filter((e) => e !== email) });
    },
    /** What "Enviar" sends. */
    message: () => ({
      client_id: clientId,
      title: title.trim(),
      body: body.trim(),
      mode,
      due,
      audience: audienceBody(audience),
    }),
    reset() {
      step = "audience";
      audience = emptyAudience();
      title = body = query = "";
      mode = "done";
      due = null;
      clientId = crypto.randomUUID();
    },
  };
}

export type BroadcastDraft = ReturnType<typeof createBroadcastDraft>;
