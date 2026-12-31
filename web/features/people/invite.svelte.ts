import { tick, untrack } from "svelte";
import { confirmsRoomName } from "../../../shared/privateRoom";
import { registerDialog } from "../../lib/studio/dialogController";
import { createPeopleRequest } from "./api";
import {
  inviteIssue,
  inviteMessage,
  inviteOptions,
  splitEmails,
  writeToClipboard,
  type InviteOption,
} from "./model";
import { createPeopleSession } from "./session";
import type { InviteDialogProps, Translate } from "./types";
import { issueText, sentText } from "./words";

/** What the dialog gives its invite: its props, read when they are needed. */
export type InviteHost = {
  readonly room: InviteDialogProps["room"];
  readonly friends: readonly string[];
  readonly vb: InviteDialogProps["vb"];
  readonly request: InviteDialogProps["request"];
  open: boolean;
};

/** The state of "Convidar pessoas": who is picked, the suggestions, the send, and the invites that wait. */
export function createInvite(host: InviteHost) {
  const session = untrack(() => createPeopleSession(host.room.id));
  const http = untrack(() => createPeopleRequest(host.room.id));
  const t: Translate = (text, vars) => host.vb.t(text, vars);
  const origin = typeof location === "undefined" ? "" : location.origin;
  let alive = true;
  let input: HTMLInputElement | null = null;
  let nameInput: HTMLInputElement | null = null;

  let picked = $state.raw<string[]>([]);
  let query = $state.raw("");
  let active = $state.raw(0);
  let listOpen = $state.raw(false);
  let sending = $state.raw(false);
  let failures = $state<Record<string, string>>({});
  let linkCopied = $state.raw(false);
  let confirming = $state.raw<string | null>(null);
  /** Sala privada: the confirmation step is on screen, and the name typed in it. */
  let reviewing = $state.raw(false);
  let typedName = $state.raw("");

  const label = (email: string) =>
    host.room.names?.[email] || host.vb.name(email);
  /** A Sala privada (shared/privateRoom.ts): only its owner invites, after a step that says the person reads the
   *  whole history and asks for the room's name; it never opens to a company or an organization. */
  const isPrivate = () => !!host.room.book.private;
  const ownerOnly = () => isPrivate() && host.room.me !== host.room.book.owner;
  const nameOk = () => confirmsRoomName(typedName, host.room.book.title ?? "");
  const typed = () => query.trim().toLowerCase();
  const issueOf = (email: string) => {
    const issue = inviteIssue(host.room, email);
    if (issue === "invalid") return t("Email inválido");
    return issue === "member" ? t("Já está na sala") : null;
  };
  const checked = $derived(
    picked.map((email) => ({ email, issue: issueOf(email) })),
  );
  const ready = $derived(
    checked.filter((person) => !person.issue).map((person) => person.email),
  );
  const options = $derived(
    inviteOptions(host.room, host.friends, typed(), picked, label),
  );
  const canSend = () =>
    !sending &&
    !ownerOnly() &&
    ready.length > 0 &&
    ready.length === picked.length;

  /** Closing forgets what was typed; the pending invites stay (they are the room's). */
  const forget = () => {
    picked = [];
    query = "";
    listOpen = false;
    failures = {};
    confirming = null;
    linkCopied = false;
    reviewing = false;
    typedName = "";
  };
  const dispose = () => {
    alive = false;
    session.dispose();
  };
  const close = () => {
    host.open = false;
  };
  $effect(() => session.sync(host.room));
  $effect(() => dispose);
  $effect(() => {
    if (host.open) return registerDialog(close);
  });
  $effect(() => {
    if (!host.open) untrack(forget);
  });
  $effect(() => {
    if (active >= options.length) active = Math.max(0, options.length - 1);
  });

  function add(emails: string[]) {
    const next = emails.filter((email) => !picked.includes(email));
    if (next.length) picked = [...picked, ...next];
    for (const email of next) delete failures[email];
    query = "";
    listOpen = false;
    active = 0;
  }
  function drop(email: string) {
    picked = picked.filter((item) => item !== email);
    delete failures[email];
    input?.focus();
  }
  function choose(option: InviteOption) {
    if (option.state) return;
    add([option.email]);
    input?.focus();
  }
  function enter() {
    const option = listOpen ? options[active] : undefined;
    if (option && !option.state) choose(option);
    else if (typed()) add(splitEmails(query));
    else if (canSend()) void send();
  }
  function move(step: 1 | -1) {
    active = Math.max(0, Math.min(active + step, options.length - 1));
  }
  /** One request per email. A waiting invite is sent again. */
  const request = (emails: readonly string[], confirm: string | undefined) => {
    const ask = host.request || http;
    return Promise.all(
      emails.map((email) =>
        session.mutate(
          host.room.pending?.includes(email) ? "resend" : "invite",
          email,
          (action, who) => ask(action, who, confirm),
        ),
      ),
    );
  };
  async function review() {
    reviewing = true;
    typedName = "";
    await tick();
    nameInput?.focus();
  }
  async function send() {
    if (!canSend()) return;
    // A Sala privada: first the step that confirms who comes in, then the invites with the typed name.
    if (isPrivate() && !reviewing) return review();
    if (isPrivate() && !nameOk()) return;
    const emails = [...ready];
    const confirm = isPrivate() ? typedName : undefined;
    sending = true;
    failures = {};
    const results = await request(emails, confirm);
    reviewing = false;
    // The room changed (or the panel left) while the invites went out: nothing here to update.
    if (!alive) return;
    sending = false;
    const failed = emails.filter((_, index) => !results[index]);
    const sent = emails.filter((_, index) => results[index]);
    if (sent.length) host.vb.notice?.(sentText(sent, label, t));
    if (!failed.length) return close();
    failures = Object.fromEntries(
      failed.map((email) => [
        email,
        issueText(session.issue(email), "Convite não enviado.", t),
      ]),
    );
    picked = picked.filter((email) => failed.includes(email));
    await tick();
    input?.focus();
  }

  return {
    t,
    label,
    /** They have a name to show beside their email. */
    named: (email: string) => label(email) !== email,
    session: session.state,
    get room() {
      return host.room;
    },
    get friends() {
      return host.friends;
    },
    avatarVersion: (email: string) => host.vb.avatarVersion(email),
    get private() {
      return isPrivate();
    },
    get ownerOnly() {
      return ownerOnly();
    },
    // ---- who is picked ----
    /** The picked emails, each with why it can't be invited. */
    get picked() {
      return checked;
    },
    get ready() {
      return ready;
    },
    get failures() {
      return failures;
    },
    drop,
    // ---- the field ----
    get query() {
      return query;
    },
    set query(value: string) {
      query = value;
    },
    get options() {
      return options;
    },
    get active() {
      return active;
    },
    get listOpen() {
      return listOpen;
    },
    closeList() {
      listOpen = false;
    },
    choose,
    typing() {
      // A pasted list ("a@x.com, b@y.com") or a separator after an email: chips at once.
      if (/[\s,;]/.test(query) && query.includes("@")) {
        add(splitEmails(query));
        return;
      }
      active = 0;
      listOpen = !!typed();
    },
    key(event: KeyboardEvent) {
      const arrow = { ArrowDown: 1, ArrowUp: -1 } as const;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!listOpen || !options.length) return;
        event.preventDefault();
        move(arrow[event.key]);
      } else if (event.key === "Enter") {
        event.preventDefault();
        enter();
      } else if (event.key === "Backspace" && !query && picked.length) {
        drop(picked[picked.length - 1]!);
      } else if (event.key === "Escape" && listOpen) {
        // Esc closes the suggestions first, then the modal.
        event.stopPropagation();
        listOpen = false;
      }
    },
    focus: () => input?.focus(),
    field(node: HTMLInputElement) {
      input = node;
      return () => {
        input = null;
      };
    },
    // ---- the send, and a Sala privada's confirmation ----
    get sending() {
      return sending;
    },
    get reviewing() {
      return reviewing;
    },
    get canSend() {
      return canSend() && (!reviewing || nameOk());
    },
    get typedName() {
      return typedName;
    },
    set typedName(value: string) {
      typedName = value;
    },
    nameField(node: HTMLInputElement) {
      nameInput = node;
      return () => {
        nameInput = null;
      };
    },
    confirmName() {
      if (nameOk()) void send();
    },
    send: () => void send(),
    /** "Voltar" from the confirmation, else "Cancelar". */
    back() {
      if (!reviewing) return close();
      reviewing = false;
      void tick().then(() => input?.focus());
    },
    // ---- the room's link ----
    get link() {
      return `${origin}/b/${host.room.id}`;
    },
    get linkCopied() {
      return linkCopied;
    },
    async copyLink() {
      try {
        await navigator.clipboard?.writeText(`${origin}/b/${host.room.id}`);
        linkCopied = true;
        setTimeout(() => (linkCopied = false), 1600);
      } catch {
        linkCopied = false;
      }
    },
    // ---- the invites that wait ----
    /** The invite whose "Cancelar convite" asks to be sure. */
    get confirming() {
      return confirming;
    },
    askToCancel(email: string) {
      confirming = email;
    },
    keep() {
      confirming = null;
    },
    async cancel(email: string) {
      if (await session.mutate("remove", email, host.request || http))
        confirming = null;
    },
    resend(email: string) {
      void session.mutate("resend", email, host.request || http);
    },
    copy(email: string) {
      const text = inviteMessage(host.room, email, origin, host.vb.t);
      void session.copy(email, writeToClipboard(text));
    },
  };
}
export type Invite = ReturnType<typeof createInvite>;
