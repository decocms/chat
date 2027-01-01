import type { ForwardSelection } from "../../forward/selection";
import { startForward } from "../../forward/selection";
import { forwardable } from "../../forward/model";
import { classify } from "../../optimistic";
import { isChatChannelId } from "../../../../shared/dm";
import { briefOf } from "../../../../shared/inboxBrief";
import type { MessageEdit } from "../editing";
import { messageAppParts } from "../messageApps";
import {
  canEditMessage,
  canStartThread,
  continues,
  mentionsReader,
  messageKind,
  startsThread,
  threadFrom,
  type MessageStatus,
} from "../model";
import { createAttention } from "./attention.svelte";
import { createThreading } from "./threading.svelte";
import { createMessageToolbar } from "./toolbar.svelte";
import type { MessageProps } from "./types";

export type MessageView = ReturnType<typeof createMessageView>;
/** What a message is now (sent or not, picked, edited, waiting on you), and what it does. */
export function createMessageView(
  props: () => MessageProps,
  stores: {
    selection: () => ForwardSelection | null;
    editing: () => MessageEdit | null;
  },
) {
  let article = $state.raw<HTMLElement>();
  let active = true;
  $effect(() => () => {
    active = false;
  });
  const message = () => props().message,
    room = () => props().room,
    origin = () => !!props().origin;
  // Your message before the room's copy of it (optimistic send, composer/outbox.ts): dimmed while it goes, "Não
  // enviada" when it failed, both on its line. It has no actions or reactions: it is not in the room yet.
  const outgoing = () => message().outgoing;
  const inRoom = () => !origin() && !outgoing();
  const kind = $derived.by(() => messageKind(message()));
  // Reminders, issues, deploy banners and notices are one small line that opens on a click (Gui #6969): no avatar,
  // no name, smaller than what people say, and a run of them stacks tight.
  const compact = () => kind !== "regular";

  // Selection mode (forward, like WhatsApp): a column of checkboxes at the left, the message moves to the right, and a
  // click anywhere on the message picks it. Links, files and buttons in it do nothing meanwhile.
  function isSelecting() {
    const selection = stores.selection();
    return (
      inRoom() &&
      selection?.room === room().id &&
      selection.thread === message().thread
    );
  }
  const selecting = $derived.by(isSelecting);
  const pickable = () => selecting && forwardable(message());
  const picked = () =>
    pickable() && !!stores.selection()?.ids.includes(message().id);

  // Edited in place (like Discord): the text is a box until Enter or Esc; no toolbar meanwhile.
  const editable = () => inRoom() && canEditMessage(room(), message());
  function isEditing() {
    const edit = stores.editing();
    return edit?.room === room().id && edit.id === message().id && editable();
  }
  const editing = $derived.by(isEditing);

  // A wait on you (the orange row) goes once you answered it, like a mention (answeredByReader): at once, before the
  // server's copy of your waits drops it (src/book.ts reactedHere, answeredHere).
  const isWaiting = () => !props().answered && props().vb.waiting(message().id);
  const waiting = $derived.by(isWaiting);
  const attention = createAttention(() => waiting);
  const toolbar = createMessageToolbar(() => article);
  const threading = createThreading(props);

  // An app on a line of its own (a doc marker) is drawn in place, where the room's apps can run (actions.apps).
  function partsNow() {
    const { text, deleted } = message();
    return props().actions.apps && text && !deleted
      ? messageAppParts(text)
      : null;
  }
  const appParts = $derived.by(partsNow);
  /** A message with a thread offers "Abrir thread" (Gimenes #5068). */
  const threadHere = () =>
    inRoom() ? threadFrom(room(), message()) : undefined;
  const threadable = () => inRoom() && canStartThread(room(), message());
  return {
    attention,
    toolbar,
    threading,
    get article() {
      return article;
    },
    set article(node) {
      article = node;
    },
    get outgoing() {
      return outgoing();
    },
    get kind() {
      return kind;
    },
    get compact() {
      return compact();
    },
    get selecting() {
      return selecting;
    },
    get pickable() {
      return pickable();
    },
    get picked() {
      return picked();
    },
    get editing() {
      return editing;
    },
    get waiting() {
      return waiting;
    },
    get appParts() {
      return appParts;
    },
    /** A reply always opens with its own header (and the quote line above it), like Discord. */
    get continuous() {
      return continues(props().previous, message());
    },
    /** Its sound, if it was recorded in the composer: the player takes the place of the file, and its text is the
     *  transcript. */
    get spoken() {
      return message().deleted
        ? undefined
        : message().files?.find((file) => file.voice);
    },
    /** chat's summary of the day in your smart Inbox (SmartBrief): it draws its own greeting, with the counts of now.
     *  No label by the name: chat's name and the time say whose it is (Pamela). */
    get brief() {
      return (
        message().author === "ai" &&
        !!props().actions.inboxBrief &&
        !!briefOf(message().card)
      );
    },
    get fireHot() {
      const { id, kind: by, author } = message(),
        { fireCard } = props().actions;
      return (
        !origin() &&
        by === "agent" &&
        author === room().me &&
        fireCard?.id === id &&
        fireCard.hot
      );
    },
    /** A message that @mentions you keeps a tinted row (Bahia, 10/12): the line that called you stands out in a busy
     *  thread, until you answer it: a reaction, or a line of yours after it in its thread (answeredByReader), the same
     *  rule as the orange of a wait. A wait on you has its own warning row, which wins. */
    get mentionsMe() {
      return (
        inRoom() &&
        !compact() &&
        !waiting &&
        !props().answered &&
        mentionsReader(message(), room())
      );
    },
    /** Reactions go on people's and agents' messages, not on chat notices, issues or reminders. */
    get reactable() {
      return (
        !origin() &&
        kind !== "issue" &&
        kind !== "notice" &&
        kind !== "reminder"
      );
    },
    get canEdit() {
      return editable();
    },
    get canDelete() {
      const { author, deleted } = message();
      return (
        !deleted && !startsThread(room(), message()) && author === room().me
      );
    },
    /** For the room's owner, an edited or deleted message: its earlier versions (null until asked for). */
    get history() {
      const { id, edited, deleted } = message();
      return room().book.owner === room().me && (edited || deleted)
        ? (room().history?.[id] ?? null)
        : undefined;
    },
    /** "Criar thread", or "Abrir thread" when it has one. */
    get thread() {
      if (threadable()) return { open: false, run: threading.start };
      const id = threadHere();
      return id
        ? { open: true, run: () => props().actions.openThread?.(id) }
        : { open: false, run: undefined };
    },
    get forward() {
      return !origin() && props().actions.forward && forwardable(message())
        ? () => startForward(message(), room().id)
        : undefined;
    },
    pick(event: MouseEvent) {
      if (!selecting) return;
      event.preventDefault();
      event.stopPropagation();
      if (pickable()) props().onpick?.(message().id, event.shiftKey);
    },
    /** A touch: a swipe replies, a long press opens the actions. */
    get touch() {
      return {
        enabled: inRoom() && !editing && !selecting,
        reply() {
          if (active && !isChatChannelId(room().id))
            props().actions.reply(message().id);
        },
        hold() {
          if (active) toolbar.hold();
        },
      };
    },
    /** "Pedir de novo" (Pamela, thread 3a2c316c): a reply to your request that mentions the agent that stopped on it.
     *  A reply to your own agent wakes it (chat#969); the footer reads the reply as a try (model.ts resumeStatuses). */
    async askAgain(status: MessageStatus) {
      if (!status.resume) return false;
      const { actions, vb } = props(),
        { id, thread } = message();
      const answer = await actions.request({
        t: "msg",
        thread,
        text: vb.t("@{agent} retoma isto?", { agent: status.resume.tag }),
        // A run has one line, at its end: the request can be a message before this one.
        reply_to: status.on?.id ?? id,
        client_id: crypto.randomUUID(),
        sent_via: "web",
      });
      return classify(answer) !== "refused";
    },
  };
}
