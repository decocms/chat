import { isSmartInboxId } from "../../../../shared/dm";
import type { Room } from "../../../../shared/room";
import { rememberSmartInboxId, smartInboxId } from "../../smart-inbox/inboxId";
import type { ShellAccount } from "./account.svelte";
import type { ShellPlace } from "./place.svelte";

const NOBODY: readonly string[] = [];
/** What the sidebar's search needs of a room. */
type SearchRoom = Pick<Room, "id" | "me" | "members" | "messages" | "epics"> & {
  names?: Record<string, string>;
  book: { title: string };
};
/** The smart Inbox as the search needs it: no messages loaded here, the server finds them. */
const inboxOf = (id: string, email: string): SearchRoom => ({
  id,
  me: email,
  members: [email],
  names: undefined,
  messages: [],
  epics: [],
  book: { title: "Inbox" },
});
/**
 * What the sidebar bar's search looks in. It is always there on a computer (Gimenes, 2026-12-18: one search, in the
 * sidebar's bar). Only what it searches changes: the open DM or group ("Buscar na conversa"), else the smart Inbox's
 * room ("Buscar no Inbox"): open, or by its id under the home, `/?inbox` and a thread the Inbox opened (the server's
 * search).
 *
 * The smart Inbox's id is not among /api/me's books: it is kept in this browser per account, and one shared request
 * serves the landing and the sidebar (inboxId.ts). A remount or a route change asks nothing more, and never cancels it.
 */
export class SmartRoom {
  #place: ShellPlace;
  #phone: () => boolean;
  #signed: ShellAccount;
  #open: () => Room | null;
  #found = $state.raw<{ account: string; id: string } | null>(null);
  constructor(
    place: ShellPlace,
    phone: () => boolean,
    signed: ShellAccount,
    /** The room that is open. */
    open: () => Room | null,
    ask: (signal: AbortSignal) => Promise<{ id: string }>,
    current: () => boolean,
  ) {
    this.#place = place;
    this.#phone = phone;
    this.#signed = signed;
    this.#open = open;
    const find = (account: string, here: string | null) => {
      if (here) {
        rememberSmartInboxId(account, here);
        this.#found = { account, id: here };
        return;
      }
      void smartInboxId(account, ask).then(
        (id) => {
          if (current()) this.#found = { account, id };
        },
        () => {
          /* Offline: asked again on the next account or route change. */
        },
      );
    };
    $effect(() => {
      const account = this.#account;
      if (account && !this.#id)
        find(account, place.smartDesk ? place.roomId : null);
    });
  }
  #account = $derived.by(() => (this.#phone() ? null : this.#signed.email));
  #id = $derived.by(() =>
    this.#account && this.#found?.account === this.#account
      ? this.#found.id
      : null,
  );
  #conversation = $derived.by(() => {
    if (this.#phone() || !this.#place.dmRoute) return null;
    const room = this.#open();
    return room?.id === this.#place.roomId ? room : null;
  });
  #inbox = $derived.by(() =>
    this.#id && this.#account ? inboxOf(this.#id, this.#account) : null,
  );
  /** The room to search, or nothing yet. */
  readonly room = $derived.by<SearchRoom | undefined>(
    () => this.#conversation ?? this.#inbox ?? undefined,
  );
  /** The search is the Inbox's, not an open conversation's. */
  readonly inbox = $derived.by(
    () => !this.room || isSmartInboxId(this.room.id),
  );
  /** Who can be picked in the search's field. */
  readonly email = $derived.by(() => this.room?.me ?? this.#signed.email ?? "");
  readonly members = $derived.by(() => this.room?.members ?? NOBODY);
}
