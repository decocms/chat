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

export function createDmSend(given: {
  drafts: ComposerDrafts;
  /** Your email: what you wrote is kept for it only. */
  account: string;
  /** The same `clientId` again is the same message: the Inbox keeps one. */
  toInbox: (text: string, clientId: string) => Promise<CommandOutcome>;
  /** The Inbox has the message. */
  onaccepted: () => void;
  noUpload: ComposerUpload;
}) {
  const entry = given.drafts.entry({
    account: given.account,
    roomId: DM_ROOM,
    thread: THREAD,
  });
  /** The Inbox took it, and no copy of it comes to this DM: this is the copy that an unsent message waits for. Without
   *  it the message would show "Não enviada" some seconds later. */
  function settle(room: Room, clientId: string, text: string) {
    const copy: Room["messages"][number] = {
      id: 0,
      thread: THREAD,
      author: given.account,
      kind: null,
      text,
      ts: Date.now(),
      client_id: clientId,
    };
    entry.observeEcho({ ...room, messages: [copy] });
  }
  const request =
    (room: Room) =>
    async (command: RoomCommand): Promise<CommandOutcome> => {
      if (command.t !== "msg" || !command.text?.trim() || !command.client_id)
        return { ok: false, error: "forbidden" };
      const answer = await given.toInbox(command.text, command.client_id);
      if (!answer.ok) return answer;
      // First the message leaves, then the DM closes: nothing stays behind to send again.
      settle(room, command.client_id, command.text);
      given.onaccepted();
      return answer;
    };
  const outbox: ChatOutbox = {
    items: entry.outbox,
    retry: entry.retry,
    discard: entry.discard,
  };
  return {
    request,
    outbox,
    /** The DM is on screen: what was on its way when the page went, or got no answer, goes once more by itself. */
    resume: (room: Room) =>
      entry.sync(room, request(room), given.noUpload, true),
  };
}
