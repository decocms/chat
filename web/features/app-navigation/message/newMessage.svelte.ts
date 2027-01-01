import type { MeResult } from "../../../../shared/schemas";
import type { Contact } from "../contacts";
import { findPeople } from "./people";

const NOBODY: readonly Contact[] = [];

/** The message that you start from "+": who it is for, and what went wrong. It starts again each time it closes. */
export function createNewMessage(
  button: () => {
    me: MeResult;
    onconnect?: (email: string, text?: string) => Promise<string | undefined>;
    ongroup?: (emails: string[]) => Promise<string>;
  },
) {
  let open = $state.raw(false);
  let leaves = $state.raw(false);
  let query = $state.raw("");
  let draft = $state.raw("");
  let stranger = $state.raw<string | null>(null);
  let busy = $state.raw(false);
  let sent = $state.raw(false);
  let failed = $state.raw(false);
  let picked = $state.raw(NOBODY);
  const found = $derived(findPeople(button().me, query, picked));
  $effect(() => {
    if (open) return;
    query = draft = "";
    stranger = null;
    picked = NOBODY;
    sent = failed = false;
  });

  /** Runs one request, and says if it did not go. */
  async function send(request: () => Promise<void>) {
    busy = true;
    failed = false;
    try {
      await request();
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }

  return {
    get open() {
      return open;
    },
    set open(next) {
      open = next;
      leaves = false;
    },
    /** It closed because the conversation opens: that page is on its way. */
    get leaves() {
      return leaves;
    },
    close() {
      open = false;
    },
    get query() {
      return query;
    },
    set query(next) {
      query = next;
    },
    /** The first message to someone outside your rooms. */
    get draft() {
      return draft;
    },
    set draft(next) {
      draft = next;
    },
    /** The email outside your rooms that you write to: the form of the request is on screen. */
    get stranger() {
      return stranger;
    },
    /** Who matches what you typed, and the email outside your rooms that it is. */
    get found() {
      return found;
    },
    /** The people of the group that you make. */
    get picked() {
      return picked;
    },
    get busy() {
      return busy;
    },
    /** Your last request went. */
    get sent() {
      return sent;
    },
    get failed() {
      return failed;
    },
    pick(person: Contact) {
      picked = [...picked, person];
      query = "";
      failed = sent = false;
    },
    unpick(email: string) {
      picked = picked.filter((person) => person.email !== email);
    },
    writeTo(email: string) {
      stranger = email;
    },
    backToPeople() {
      stranger = null;
    },
    /** Opens the DM with this person, or sends the message request with its first message. */
    connect(email: string, first?: string) {
      const { onconnect } = button();
      if (busy || !onconnect) return;
      void send(async () => {
        if (await onconnect(email, first)) {
          leaves = true;
          open = false;
          return;
        }
        sent = true;
        stranger = null;
        query = draft = "";
      });
    },
    /** Opens a group conversation with the people that you picked. */
    group() {
      const { ongroup } = button();
      if (busy || !ongroup || picked.length < 2) return;
      void send(async () => {
        await ongroup(picked.map((person) => person.email));
        leaves = true;
        open = false;
      });
    },
  };
}
export type NewMessageState = ReturnType<typeof createNewMessage>;
