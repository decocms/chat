import { briefKey, ownsKeys, undoKey } from "../brief";
import { Dismissed } from "./dismissed.svelte";
import { Reminder } from "./reminder.svelte";
import { BriefSummary, type BriefSource } from "./summary.svelte";
import { Sweep } from "./sweep.svelte";
import { BriefTriage } from "./triage.svelte";
import { UndoLast } from "./undo.svelte";

/** One summary of the day on screen: what it holds, and what goes from one part of it to another. */
export class BriefDay {
  undo: UndoLast;
  summary: BriefSummary;
  sweep: Sweep;
  dismissed: Dismissed;
  reminder: Reminder;
  triage: BriefTriage;
  constructor(read: () => BriefSource) {
    this.undo = new UndoLast(
      () => read().port,
      (key) => {
        // Open again, here and in the triage.
        this.summary.reopen(key);
        this.triage.reopened(key);
      },
    );
    this.summary = new BriefSummary(read, this.undo);
    this.sweep = new Sweep(this.summary);
    this.dismissed = new Dismissed(read, this.summary);
    this.reminder = new Reminder(read, this.summary);
    this.triage = new BriefTriage(read, this.summary, this.undo);
  }
  startTriage = () => {
    if (!this.summary.queue.length) return;
    this.sweep.hide();
    this.dismissed.hide();
    this.triage.start();
  };
  /** "Ver as dispensadas", from "Tudo em dia". */
  seeDismissed = () => {
    this.summary.back();
    this.dismissed.show();
  };
  /** T (or "Triar agora") opens the triage; inside it, TriageFocus has the keys. Z (or ⌘Z) is "Desfazer" while it
   *  shows, in the triage too. Only the newest summary on screen has them: `message` is this one's. */
  key(event: KeyboardEvent, message: number) {
    if (!ownsKeys(message) || event.defaultPrevented) return;
    const undo = this.undo.current;
    if (undo && undo.state !== "sending" && undoKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      void this.undo.run();
      return;
    }
    if (this.triage.on || briefKey(event) !== "t" || !this.summary.queue.length)
      return;
    event.preventDefault();
    this.startTriage();
  }
}
