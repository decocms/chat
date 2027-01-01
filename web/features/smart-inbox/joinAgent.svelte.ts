import type { RoomAgentSession } from "../agents/room";
import type { LigarOption } from "./agents";

export const optionKey = (option: LigarOption) =>
  `${option.machine.id}:${option.kind}`;

/** "Ligar como @nome": one agent at a time joins the room. */
export class JoinAgent {
  /** The option that is joining now. */
  busy = $state<string | null>(null);
  failed = $state(false);
  #owner: RoomAgentSession;
  constructor(owner: RoomAgentSession) {
    this.#owner = owner;
  }
  async join(option: LigarOption) {
    if (this.busy) return;
    this.busy = optionKey(option);
    this.failed = false;
    const status = await this.#owner.addAgent({
      machine: option.machine.id,
      kind: option.kind,
      name: option.name,
    });
    this.busy = null;
    if (status !== null) this.failed = true;
  }
}
