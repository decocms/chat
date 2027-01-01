import { getLocalTimeZone, type DateValue } from "@internationalized/date";
import { nextMondayAt9, tomorrowAt9 } from "../brief";

/** S: Amanhã 9h (1), Segunda 9h (2), Escolher… (3: a day, at 9h). */
export class SnoozeMenu {
  open = $state(false);
  /** "Escolher…": the calendar is in the menu's place. */
  picking = $state(false);
  #snooze: (until: number) => void;
  constructor(snooze: (until: number) => void) {
    this.#snooze = snooze;
    $effect(() => {
      if (!this.open) this.picking = false;
    });
  }
  toggle() {
    this.open = !this.open;
  }
  close() {
    this.open = false;
  }
  choose = (option: number) => {
    if (option === 3) {
      this.picking = true;
      return;
    }
    this.open = false;
    this.#snooze(option === 1 ? tomorrowAt9() : nextMondayAt9());
  };
  pick = (day: DateValue | undefined) => {
    if (!day) return;
    const until = day.toDate(getLocalTimeZone());
    until.setHours(9, 0, 0, 0);
    this.open = false;
    this.picking = false;
    this.#snooze(until.getTime());
  };
}
