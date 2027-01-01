import type { ScheduledItem } from "../../../shared/schedule";
import type { ScheduleDesk, ScheduleSheet } from "./desk";

/** The picker's button: the new time of an item, or the schedule of what is in the composer. */
export function createTiming(
  props: () => {
    desk: ScheduleDesk;
    /** What is on screen. */
    sheet: ScheduleSheet | null;
    /** Schedules what is in the composer: why it could not, or null. */
    onschedule: (at: number) => Promise<string | null>;
  },
) {
  let pending = $state.raw(false);
  let refused = $state.raw("");
  // A refusal is about the picker that is open: it goes when the sheet changes.
  const sheet = $derived(props().sheet);
  $effect(() => {
    void sheet;
    refused = "";
  });
  async function change(item: ScheduledItem | undefined, at: number) {
    const { desk, onschedule } = props();
    if (item) {
      if (await desk.retime(item, at)) desk.close();
      return;
    }
    const reason = await onschedule(at);
    if (reason === null) desk.close();
    else refused = reason;
  }
  return {
    get pending() {
      return pending;
    },
    get refused() {
      return refused;
    },
    async confirm(at: number) {
      if (pending || sheet?.kind !== "when") return;
      pending = true;
      await change(sheet.item, at);
      pending = false;
    },
  };
}
