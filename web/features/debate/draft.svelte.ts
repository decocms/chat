import type { RoomCommand } from "../../../shared/commands";
import {
  DEBATE_MAX_MESSAGES,
  DEBATE_MAX_MINUTES,
  DEBATE_MESSAGES,
  DEBATE_MINUTES,
} from "../../../shared/room";

export const NO_JUDGE = "-";
/** A whole number from 1 to `max`, or null. */
const whole = (v: string, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/** What the form of "Liberar conversa" holds (DebateDialog). */
export class DebateDraft {
  goal = $state("");
  picked = $state<string[]>([]);
  messages = $state(String(DEBATE_MESSAGES));
  minutes = $state(String(DEBATE_MINUTES));
  judge = $state(NO_JUDGE);
  error = $state("");
  sending = $state(false);
  /** Each open starts again, with these agents picked. */
  reset(picked: string[]) {
    this.goal = "";
    this.error = "";
    this.messages = String(DEBATE_MESSAGES);
    this.minutes = String(DEBATE_MINUTES);
    this.judge = NO_JUDGE;
    this.picked = picked;
  }
  toggle = (id: string, on: boolean) => {
    this.picked = on
      ? [...this.picked, id]
      : this.picked.filter((x) => x !== id);
  };
  ready() {
    return (
      !!this.goal.trim() &&
      this.picked.length >= 2 &&
      whole(this.messages, DEBATE_MAX_MESSAGES) !== null &&
      whole(this.minutes, DEBATE_MAX_MINUTES) !== null
    );
  }
  /** Sends it; true when it went (else `error` says why). */
  async send(
    thread: string,
    send: (command: RoomCommand) => Promise<string | null>,
  ) {
    if (!this.ready() || this.sending) return false;
    this.sending = true;
    this.error = "";
    const refused = await send({
      t: "debate.open",
      id: thread,
      goal: this.goal.trim(),
      agents: this.picked,
      judge: this.judge === NO_JUDGE ? null : this.judge,
      messages: whole(this.messages, DEBATE_MAX_MESSAGES)!,
      minutes: whole(this.minutes, DEBATE_MAX_MINUTES)!,
    });
    this.sending = false;
    this.error = refused ?? "";
    return !refused;
  }
}
