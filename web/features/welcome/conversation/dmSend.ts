// What you write in your DM with @chat. Nobody reads that DM, so a message goes to your Inbox; until the Inbox has it,
// it waits here as an unsent message waits in a room (composer/outbox.ts): on screen, with "Tentar de novo" and
// "Apagar" when it was not sent, and in this browser for your account, so a reload keeps it.
import type { Room } from "../../../../shared/room";
import type { CommandOutcome, RoomCommand } from "../../../../shared/commands";
import type { ChatOutbox } from "../../../app/chatTypes";
import type { ComposerDrafts } from "../../composer/drafts";
import type { ComposerUpload } from "../../composer/types";

/** The DM's id for the composer. Always the same: your chat channel can get its own id later, and what you wrote must
 *  not stay under the old one. It has the channel's shape (shared/dm.ts), as the DM on screen. */
export const DM_ROOM = `ch${"0".repeat(20)}`;
const THREAD = "main";
/** The DM on screen now, by the page's drafts. You can leave it and come back while a message is on its way: the one
 *  that is on screen when the answer comes is the one that closes. */
const onScreen = new WeakMap<
  ComposerDrafts,
  { account: string; accepted: () => void }
>();

export function createDmSend(given: {
  drafts: ComposerDrafts;
  /** The DM on screen. What you write is kept for its person (`me`) only. */
  room: () => Room;
  /** The same `clientId` again is the same message: the Inbox keeps one. */
  toInbox: (text: string, clientId: string) => Promise<CommandOutcome>;
  /** The Inbox has the message. Not called while the DM is not on screen: you stay where you are. */
  onaccepted: () => void;
  noUpload: ComposerUpload;
}) {
  const room = () => ({ ...given.room(), id: DM_ROOM });
  const account = given.room().me,
    { drafts } = given;
  const entry = drafts.entry({
    account,
    roomId: DM_ROOM,
    thread: THREAD,
  });
  /** The Inbox took it, and no copy of it comes to this DM: this is the copy that an unsent message waits for. Without
   *  it the message would show "Não enviada" some seconds later. */
  function settle(here: Room, clientId: string, text: string) {
    const copy: Room["messages"][number] = {
      id: 0,
      thread: THREAD,
      author: account,
      kind: null,
      text,
      ts: Date.now(),
      client_id: clientId,
    };
    entry.observeEcho({ ...here, messages: [copy] });
  }
  async function request(command: RoomCommand): Promise<CommandOutcome> {
    if (command.t !== "msg" || !command.text?.trim() || !command.client_id)
      return { ok: false, error: "forbidden" };
    // Read before the wait: you can leave the DM while it goes.
    const here = room();
    const answer = await given.toInbox(command.text, command.client_id);
    if (!answer.ok) return answer;
    // First the message leaves, then the DM closes: nothing stays behind to send again.
    settle(here, command.client_id, command.text);
    const shown = onScreen.get(drafts);
    if (shown?.account === account) shown.accepted();
    return answer;
  }
  const outbox: ChatOutbox = {
    items: entry.outbox,
    retry: entry.retry,
    discard: entry.discard,
  };
  return {
    /** The DM as the composer has it. */
    room,
    request,
    outbox,
    /** The DM is on screen: what was on its way when the page went, or got no answer, goes once more by itself.
     *  Returns what closes it. */
    open() {
      const shown = { account, accepted: () => given.onaccepted() };
      onScreen.set(drafts, shown);
      entry.sync(room(), request, given.noUpload, true);
      return () => {
        if (onScreen.get(drafts) === shown) onScreen.delete(drafts);
      };
    },
  };
}
