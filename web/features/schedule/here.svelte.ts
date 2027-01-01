import { tick, untrack } from "svelte";
import { roomHasThread } from "../../../shared/call";
import { flatText } from "../../../shared/inline/flatten";
import type { SlotNeedView } from "../composer/slotRows";
import { dialogLayer } from "../composer/restDialog.svelte";
import type { ComposerProps } from "../composer/types";
import type { ComposerThread } from "../composer/waiting/thread.svelte";
import { snackbar } from "../snackbar/store";
import { createScheduleDesk, type DeskState } from "./desk";
import { scheduledNeed } from "./rows";
import { scheduledHere, type ScheduledRoom } from "./store";
import { whenText } from "./times";

type Given = {
  /** The state of `desk`. */
  readonly state: DeskState;
  /** Yours in the whole room. */
  readonly room: ScheduledRoom;
};
type SendAt = (at: number) => Promise<string | null>;
/** "Programar envio" in a composer: yours in its thread, and what you do with them. */
export class ScheduleHere {
  #here: ComposerThread;
  #given: Given;
  /** For screen readers. */
  said = $state("");
  /** Another thread has its own desk. */
  desk = $derived.by(() => {
    void this.#here.scope;
    return untrack(() => this.#newDesk());
  });
  #room = $derived.by(() => this.#given.room);
  items = $derived.by(() => {
    const { props } = this.#here,
      room = this.#room;
    return props.scheduling
      ? scheduledHere(room.items, props.thread, (thread) =>
          roomHasThread(props.room, thread),
        )
      : [];
  });
  /** The room has a newer list than this page (the page opened, another tab changed it, or one was sent). */
  #ask = $derived.by(() => {
    const room = this.#room;
    return this.#here.props.scheduling && room.stale ? room.ask : null;
  });
  #sendAt: SendAt | null = null;
  /** What the composer's form gets of it. */
  port: ComposerProps["schedule"] = $derived.by(() =>
    this.#here.props.scheduling
      ? {
          count: this.items.length,
          openList: this.#openList,
          openPicker: () => this.desk.open({ kind: "when" }),
          attach: (send: SendAt) => {
            this.#sendAt = send;
            return () => {
              if (this.#sendAt === send) this.#sendAt = null;
            };
          },
          scheduled: (at: number) => this.#say(this.#scheduledText(at)),
        }
      : undefined,
  );
  /** Its row in the composer's slot. */
  need = $derived.by((): SlotNeedView | null => {
    const { props, now } = this.#here,
      { state } = this.#given;
    if (!props.scheduling || props.hidden) return null;
    const need = scheduledNeed(
      this.items,
      state.sheet?.kind === "list" ? null : state.undo,
      now,
      this.locale,
      props.vb.t,
      { undo: () => void this.desk.undo(), open: this.#openList },
    );
    return need && { ...need, detail: need.detail && this.show(need.detail) };
  });
  constructor(here: ComposerThread, given: Given) {
    this.#here = here;
    this.#given = given;
    $effect(() => {
      const { desk } = this;
      return () => desk.dispose();
    });
    dialogLayer(
      () => here.props.rest,
      () => given.state.sheet !== null,
      () => this.desk.closeAll(),
    );
    $effect(() => {
      if (this.#ask === null) return;
      untrack(() => this.#read());
    });
    // With nothing open, why a change did not happen is a result in the slot.
    $effect(() => {
      const { problem, sheet } = given.state;
      if (!problem || sheet) return;
      untrack(() => {
        snackbar.fail(problem.reason, problem.action);
        this.desk.solved();
      });
    });
  }
  #newDesk() {
    return createScheduleDesk({
      request: (command) => this.#here.props.request(command),
      say: (text) => this.#say(this.#here.props.vb.t(text)),
    });
  }
  #read() {
    void this.#here.props.request({ t: "schedule.list" }).catch(() => {});
  }
  #openList = () => this.desk.open({ kind: "list" });
  #say(text: string) {
    this.said = "";
    void tick().then(() => (this.said = text));
  }
  #scheduledText(at: number) {
    const { t } = this.#here.props.vb;
    return t("Programada para {when}", {
      when: whenText(at, Date.now(), this.locale, t),
    });
  }
  get locale() {
    return this.#here.props.vb.locale || "pt-BR";
  }
  /** The text of a message as one line, with the agents' names. */
  show = (text: string) => {
    const { agentsById } = this.#here.props.vb;
    return flatText(
      text,
      (kind, id) => (kind === "agent" ? agentsById?.[id]?.full : undefined),
      undefined,
      null,
    );
  };
  /** Schedules what is in the box: null when it is done, else why not. */
  send = (at: number) => this.#sendAt?.(at) ?? Promise.resolve("");
}
