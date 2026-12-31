import type { Reminder } from "../../app/panels";

/** What a reminder's row asks its panel to do. */
export type ReminderActions = {
  disclose(id: string): void;
  enable(id: string, on: boolean): void;
  edit(reminder: Reminder): void;
  /** `trigger` gets the focus back when the question closes. */
  remove(reminder: Reminder, trigger: HTMLElement): void;
};
