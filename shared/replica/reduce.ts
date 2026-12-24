// The room reducer (docs/architecture.md, "The room replica"): a room plus one room event gives the next room. Pure
// and isomorphic: the browser (web/app/roomStore.ts, the ws-me data flow) and the CLI use the same rules, so a
// replica built in either place is the same room. No Svelte, no DOM, no node: imports here.
import type { Room, RoomEvent, Message, Ack, FilesPatch } from "../room";
import { unreadLine } from "../threadForYou";

/** The threads after a patch: the changed ones replace theirs, in the Book's order (an id not in it is gone).
 *  null when the order names a thread the room does not have. */
function mergeEpics(
  epics: Room["epics"],
  changed: Room["epics"],
  order: readonly string[],
) {
  const have = new Map(epics.map((e) => [e.id, e]));
  changed.forEach((e) => have.set(e.id, e));
  if (order.some((id) => !have.has(id))) return null;
  return order.map((id) => have.get(id)!);
}
/** The files after a patch (filesPatch): the changed ones replace theirs by id, the removed ones go, newest first (the
 *  Book's order). A short list stays short: only the files the patch names join it. */
export function mergeFiles(
  files: Room["files"],
  patch: FilesPatch,
): NonNullable<Room["files"]> {
  const out = new Set([...patch.removed, ...patch.changed.map((f) => f.id)]);
  return [
    ...patch.changed,
    ...(files ?? []).filter((f) => !out.has(f.id)),
  ].sort((a, b) => b.ts - a.ts);
}
/** A message that makes its thread unread (bold) for `me`: the one rule of the room and the replica
 *  (shared/threadForYou.ts unreadLine). */
export const countsAsUnread = unreadLine;
/** The room without `thread` among its unread ones: the thread is on screen. */
export function readThread(room: Room, thread: string): Room {
  return room.unread?.includes(thread)
    ? { ...room, unread: room.unread.filter((id) => id !== thread) }
    : room;
}
/** The threads of `full` that the room really holds whole: it has as many of the thread's messages as `counts` says
 *  (up to `countsAt`, the newest message that `counts` knows). `full` is the server's claim about the window it built,
 *  but a resume does not send that window again, and a saved room keeps only its newest messages: a thread listed
 *  there with fewer messages than its count would draw as empty and never ask for the rest. A thread with no count
 *  cannot be checked, so it is not whole: its first open reads it once. */
export function wholeThreads(
  room: Pick<Room, "messages" | "counts" | "countsAt" | "full">,
): Room["full"] {
  if (!room.full?.length) return room.full;
  const at = room.countsAt ?? Infinity,
    held = new Map<string, number>();
  for (const m of room.messages)
    if (m.id <= at) held.set(m.thread, (held.get(m.thread) ?? 0) + 1);
  return room.full.filter((thread) => {
    const count = room.counts?.[thread];
    return count !== undefined && (held.get(thread) ?? 0) >= count;
  });
}
/** A whole state has the newest 5 messages of a thread that is not open. The older ones that this device has of a thread
 *  that is unread stay, so it opens at its first unread message. Not when the state's first one is not here: the
 *  thread would have a hole. */
function unreadHeld(current: Room, state: Pick<Room, "messages" | "unread">) {
  const first = new Map<string, number>();
  for (const m of state.messages)
    if (!first.has(m.thread)) first.set(m.thread, m.id);
  const have = new Set(current.messages.map((m) => m.id)),
    threads = new Set(
      (state.unread ?? []).filter((thread) => have.has(first.get(thread) ?? 0)),
    );
  return current.messages.filter(
    (m) => threads.has(m.thread) && m.id < first.get(m.thread)!,
  );
}
export function reduceRoom(
  current: Room | null,
  event: RoomEvent,
  id: string,
): Room | null {
  if (event.t === "state" && event.resume && current?.id === id) {
    // A resumed reconnect (cache plan PR 2): its messages and acks are upserted into the ones the room has; the rest
    // replaces, as a full state does. epicsSame keeps the room's threads.
    const {
      resume: _resume,
      epicsSame,
      epicsOrder,
      filesPatch,
      t: _t,
      ...rest
    } = event;
    const messages = new Map(current.messages.map((m) => [m.id, m]));
    for (const m of event.messages) messages.set(m.id, m);
    const fresh = new Set((event.acks ?? []).map((a) => a.msg_id));
    // ed=1 resume: only the changed threads came. One the room lacks (it should not happen): keep ours, and no eh,
    // so the next open gets them whole.
    const merged = epicsOrder
      ? mergeEpics(current.epics, event.epics, epicsOrder)
      : event.epics;
    const next: Room = {
      ...current,
      ...rest,
      // A resume from the log leaves out the lists with no change (Gimenes #6240): the room keeps its own. Files that
      // came are the short list again, so "all files" is no longer true.
      filesAll: "files" in rest ? rest.filesAll : current.filesAll,
      // fp=1: only the files that changed came; the room keeps its list (short or all) with them merged in.
      ...(filesPatch && !("files" in rest)
        ? { files: mergeFiles(current.files, filesPatch) }
        : {}),
      typing: {},
      messages: [...messages.values()].sort((a, b) => a.id - b.id),
      epics: epicsSame ? current.epics : (merged ?? current.epics),
      ...(!epicsSame && !merged ? { eh: undefined } : {}),
      acks: [
        ...(current.acks ?? []).filter((a) => !fresh.has(a.msg_id)),
        ...(event.acks ?? []),
      ],
    };
    // The event's `full` is about the server's window, which a resume does not send: keep only what the room holds.
    return { ...next, full: wholeThreads(next) };
  }
  if (event.t === "state") {
    // A patch with no room to merge into (it should not happen: only a resume has one): its files are the short list.
    const { filesPatch, ...state } = event;
    const held = current?.id === id ? unreadHeld(current, state) : [];
    return {
      ...state,
      ...(held.length
        ? { messages: [...held, ...state.messages].sort((a, b) => a.id - b.id) }
        : {}),
      ...(filesPatch && !state.files
        ? { files: mergeFiles([], filesPatch) }
        : {}),
      id,
      typing: {},
    };
  }
  if (!current || current.id !== id) return current;
  const s = current;
  const updateMessage = (msgId: number, patch: Partial<Message>) =>
    s.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m));
  switch (event.t) {
    case "threadFollow": {
      const unread = (s.unread ?? []).filter(
        (thread) => !event.dismissed.includes(thread),
      );
      if (event.unread && !unread.includes(event.unread))
        unread.push(event.unread);
      return {
        ...s,
        dismissedThreads: event.dismissed,
        unread,
      };
    }
    case "msg": {
      if (s.messages.some((m) => m.id === event.m.id)) return s;
      // A new line in a thread makes it unread (Book.unreadThreads); the session drops the thread you look at.
      const unread =
        countsAsUnread(event.m, s.me) &&
        !s.dismissedThreads?.includes(event.m.thread) &&
        !s.unread?.includes(event.m.thread)
          ? { unread: [...(s.unread ?? []), event.m.thread] }
          : {};
      return { ...s, messages: [...s.messages, event.m], ...unread };
    }
    case "msgCard":
      return {
        ...s,
        messages: updateMessage(event.id, { card: event.card }),
        origins: s.origins?.map((message) =>
          message.id === event.id ? { ...message, card: event.card } : message,
        ),
      };
    case "msgEdit": {
      const patch: Partial<Message> = event.deleted
        ? {
            text: "",
            deleted: event.deleted,
            files: [],
            card: null,
            choices: null,
            poll: null,
          }
        : // `edited` only when the event has it: an edit without it (a silent rewrite, or sync.ts's notice of an unedited
          // message) must not wipe the "edited" mark.
          {
            text: event.text, // raw-text: the replica keeps the stored text (rendered as markdown)
            ...(event.edited !== undefined ? { edited: event.edited } : {}),
            // An edited text is stored with its mentions as links (PR 3): its old refs would point at the old text.
            ...(event.edited !== undefined ? { refs: undefined } : {}),
          };
      return {
        ...s,
        messages: updateMessage(event.id, patch),
        origins: s.origins?.map((message) =>
          message.id === event.id ? { ...message, ...patch } : message,
        ),
      };
    }
    case "history":
      return { ...s, history: { ...s.history, [event.id]: event.versions } };
    case "moved":
      return {
        ...s,
        messages: updateMessage(event.id, { thread: event.thread }),
      };
    case "closed":
      return {
        ...s,
        messages: updateMessage(event.id, { choices: event.choices }),
      };
    case "delta": {
      const typing = { ...s.typing };
      delete typing[event.id];
      return {
        ...s,
        messages: updateMessage(event.id, { text: event.text }), // raw-text: the replica keeps the stored text
        typing,
      };
    }
    case "typing":
      return { ...s, typing: { ...s.typing, [event.id]: event.mode } };
    case "epics":
      return {
        ...s,
        epics: event.epics,
        roomTasks: event.roomTasks ?? s.roomTasks,
        // The hash of the list the Book now has (an older one sends none: a reconnect then gets them whole).
        eh: event.eh,
      };
    case "epicsPatch": {
      const epics = mergeEpics(s.epics, event.changed, event.order);
      if (!epics) return s;
      return {
        ...s,
        epics,
        roomTasks: event.roomTasks ?? s.roomTasks,
        eh: event.eh,
      };
    }
    case "docNotes":
      return { ...s, docNotes: event.notes };
    case "briefs":
      return { ...s, briefs: event.briefs };
    case "approveRules":
      return { ...s, approveRules: event.rules };
    case "doc": {
      const docs = { ...s.docs };
      if (event.stale) {
        if (event.epic) delete docs[event.epic];
        return { ...s, docs };
      }
      return event.epic
        ? { ...s, docs: { ...docs, [event.epic]: event.text ?? "" } } // raw-text: a doc, not a message
        : { ...s, doc: event.text ?? "" }; // raw-text: a doc, not a message
    }
    case "meta":
      return {
        ...s,
        book: {
          ...s.book,
          ...(event.title ? { title: event.title } : {}),
          ...(event.folder ? { folder: event.folder } : {}),
          ...(event.summary ? { summary: event.summary } : {}),
          ...(event.archived !== undefined
            ? { archived: event.archived ?? undefined }
            : {}),
        },
      };
    case "suggestions":
      return { ...s, suggestions: event.suggestions };
    case "requests":
      return { ...s, requests: event.requests };
    case "members":
      return {
        ...s,
        members: event.members,
        pending: event.pending,
        invited: event.invited,
        declined: event.declined,
        requests: event.requests ?? s.requests,
        names: event.names ?? s.names,
        handles: event.handles ?? s.handles,
        uids: event.uids ?? s.uids,
        avatars: event.avatars ?? s.avatars,
      };
    case "files":
      return {
        ...s,
        files: event.files,
        filesN: event.files.length,
        filesAll: true,
      };
    case "fileAdd":
      return {
        ...s,
        files: [
          event.file,
          ...(s.files ?? []).filter((f) => f.id !== event.file.id),
        ],
        filesN:
          (s.filesN ?? s.files?.length ?? 0) +
          ((s.files ?? []).some((f) => f.id === event.file.id) ? 0 : 1),
        ...(event.msg
          ? { fileMsgs: { ...s.fileMsgs, [event.file.id]: event.msg } }
          : {}),
      };
    case "filesPatch":
      // Never sets filesAll: a short list gets the changed files and stays short.
      return {
        ...s,
        files: mergeFiles(s.files, event),
        filesN: event.filesN ?? s.filesN,
      };
    case "openSide":
      return (s.files ?? []).some((file) => file.id === event.file.id)
        ? s
        : { ...s, files: [event.file, ...(s.files ?? [])] };
    case "reminders":
      return { ...s, reminders: event.reminders };
    case "decisions":
      return { ...s, decisions: event.decisions };
    case "pins":
      return { ...s, pins: event.pins };
    case "receipts":
      return { ...s, receipts: event.receipts };
    case "older": {
      const all = new Map(s.messages.map((m) => [m.id, m]));
      event.messages.forEach((m) => {
        if (!all.has(m.id)) all.set(m.id, m);
      });
      return { ...s, messages: [...all.values()].sort((a, b) => a.id - b.id) };
    }
    case "reactions":
      return {
        ...s,
        messages: s.messages.map((m) =>
          m.id === event.id ? { ...m, reactions: event.reactions } : m,
        ),
      };
    case "acks":
      return { ...s, acks: event.acks };
    case "ackRows": {
      const key = (a: Ack) => `${a.msg_id}|${a.agent ?? a.email}`;
      const keys = new Set(event.acks.map(key));
      return {
        ...s,
        acks: [
          ...event.acks,
          ...(s.acks ?? []).filter((a) => !keys.has(key(a))),
        ],
      };
    }
    case "poll":
      return { ...s, polls: { ...s.polls, [event.poll.id]: event.poll } };
    case "online":
      return { ...s, online: event.online };
    case "call":
      return {
        ...s,
        call: event.call,
        callThread: event.thread,
        ring: event.ring,
        consent: event.consent,
        transcriptOff: event.transcriptOff,
        noRecord: event.noRecord,
      };
    default:
      return s;
  }
}
