import type { InboxBrief } from "../../../../shared/inboxBrief";
import type { Message } from "../../../../shared/room";
import type { Translate } from "../../../lib/translate";
import type { BriefPort } from "./summary.svelte";

/** What the summary's card gets from its page. */
type Given = {
  readonly brief: InboxBrief;
  readonly message: Message;
  readonly roomId: string;
  readonly port: BriefPort;
};
/** The summary, as its page gives it now. Each part is read on its own: who reads only the port does not run again when
 *  the summary is built again (the triage's timer). */
export class BriefSource {
  /** room:message. Its message is its key (InteractiveBody's {#key}): the state it starts from is read once. */
  id = $derived.by(() => `${this.#given.roomId}:${this.#given.message.id}`);
  t: Translate;
  #given: Given;
  constructor(given: Given, t: Translate) {
    this.#given = given;
    this.t = t;
  }
  get brief() {
    return this.#given.brief;
  }
  get port() {
    return this.#given.port;
  }
}
