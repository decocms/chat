import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import type { MessageVersion } from "../../../../shared/room";
import { isChatChannelId } from "../../../../shared/dm";
import { startEditing } from "../editing";
import { optimisticReactions } from "../optimisticReactions";
import {
  actionsOf,
  barActions,
  menuGroups,
  sheetActions,
  type ActionKey,
} from "./messageActions";
import { createMessageCopy } from "./copy.svelte";
import { createMessageRemoval } from "./remove.svelte";

export type MessageActionsProps = {
  message: ChatMessage;
  roomId: string;
  actions: ChatActions;
  vb: ChatBridge;
  /** Offer the suggested reactions (not on chat notices, issues or reminders). */
  canReact: boolean;
  /** Who is looking, to mark the quick reactions they already gave. */
  me: string;
  /** "Criar thread" (Gimenes #4310): makes the thread from this message and opens it. None: the message cannot
   *  start one. */
  onthread?: () => void;
  /** The message already has a thread: the action opens it ("Abrir thread"). */
  threadOpen: boolean;
  /** Your own message (Gui #4276): you can change its text, in place (MessageEditor). */
  canEdit: boolean;
  /** Yours, or any message when you own the room. */
  canDelete: boolean;
  /** Room owner on an edited/deleted message: its earlier versions (null until asked for). */
  history?: MessageVersion[] | null;
  /** "Encaminhar" (forward, like WhatsApp): selection mode starts with this message picked. None: it cannot be
   *  forwarded. */
  onforward?: () => void;
  /** The phone's actions sheet (Gimenes #4402): holding a message opens it, from the bottom, with every action the
   *  hover toolbar has. */
  sheet: boolean;
  setSheet: (open: boolean) => void;
};

export type MessageActing = ReturnType<typeof createMessageActions>;
/** What a person can do with a message: the hover bar, its ⋯ menu and the phone's sheet offer the same actions. */
export function createMessageActions(props: () => MessageActionsProps) {
  const copy = createMessageCopy(props),
    removal = createMessageRemoval(props);
  let menuOpen = $state.raw(false),
    // The full emoji picker, past the quick ones (like Discord's and Slack's "add reaction").
    picking = $state.raw(false),
    showingHistory = $state.raw(false);
  const own = () => !!props().me && props().message.author === props().me;
  /** A chat channel (src/chatChannel.ts): nobody writes there, so no reply and no delete. */
  const receiveOnly = () => isChatChannelId(props().roomId);
  const offers: Record<ActionKey, () => boolean> = {
    reply: () => !receiveOnly(),
    thread: () => !!props().onthread,
    forward: () => !!props().onforward,
    text: () => true,
    link: () => true,
    edit: () => props().canEdit,
    history: () => props().history !== undefined,
    delete: () => props().canDelete && !receiveOnly(),
  };
  const runs: Record<ActionKey, () => void> = {
    reply: () => props().actions.reply(props().message.id),
    thread: () => props().onthread?.(),
    forward: () => props().onforward?.(),
    text: copy.text,
    link: copy.link,
    edit: () => startEditing(props().roomId, props().message.id),
    history() {
      showingHistory = true;
      const { actions, message } = props();
      void actions.request({ t: "msg.history", id: message.id });
    },
    delete: removal.ask,
  };
  const offer = () => ({
    id: props().message.id,
    can: (key: ActionKey) => offers[key](),
    threadOpen: props().threadOpen,
    copied: copy.copied,
    t: props().vb.t,
    runs,
  });
  const all = $derived.by(() => actionsOf(offer()));
  const bar = $derived.by(() => barActions(all, own()));
  const groups = $derived.by(() => menuGroups(all, own()));
  return {
    copy,
    removal,
    get bar() {
      return bar;
    },
    get groups() {
      return groups;
    },
    // The sheet offers the reply in a chat channel too, and "Apagar" wherever the message allows it.
    sheetRows: () =>
      sheetActions({
        ...offer(),
        can: (key) =>
          key === "reply" ||
          (key === "delete" ? props().canDelete : offers[key]()),
      }),
    /** ⋯ says "Copiado" for an action of its menu: the menu closed, and no button of the bar can say it. */
    get copiedInMenu() {
      return !!copy.copied && !bar.some(({ key }) => key === copy.copied);
    },
    get menuOpen() {
      return menuOpen;
    },
    setMenuOpen(value: boolean) {
      menuOpen = value;
    },
    get picking() {
      return picking;
    },
    setPicking(value: boolean) {
      picking = value;
    },
    get showingHistory() {
      return showingHistory;
    },
    setShowingHistory(value: boolean) {
      showingHistory = value;
    },
    mine(emoji: string) {
      const { me, message } = props();
      return !!me && (message.reactions?.[emoji] ?? []).includes(me);
    },
    // At once (optimisticReactions.ts): the chip under the message moves before the room answers.
    react(emoji: string) {
      const { roomId, message, me, actions } = props();
      optimisticReactions.toggle(roomId, message, emoji, me, actions.request);
    },
    /** A row of the sheet: it closes the sheet, then acts. */
    fromSheet(act: () => void) {
      props().setSheet(false);
      act();
    },
  };
}
