import { prefersReducedMotion } from "svelte/motion";
import type { ConnectionPhase } from "../../snackbar/connection";
import { retryConnection } from "../../snackbar/link";
import { snackbar, type Snack } from "../../snackbar/store";
import type { ComposerSlotProps } from "../ComposerSlot.svelte";
import {
  decide,
  linkKey,
  resultKey,
  SLOT_EMPTY,
  type SlotView,
} from "../slotMachine";
import {
  linkRow,
  noteRow,
  resultRow,
  type SlotCard,
  type SlotRowView,
} from "../slotRows";
import type { SlotHold } from "./hold.svelte";
import { askRow, pressedRow, rowSaid } from "./rows";

type Given = {
  readonly props: ComposerSlotProps;
  /** This slot draws the results and the connection. */
  readonly own: boolean;
  readonly results: readonly Snack[];
  readonly link: ConnectionPhase;
};
/** What opens and shuts when it pushes the conversation does it in this time. */
const PUSH_MS = 180;
const NONE: NonNullable<ComposerSlotProps["needs"]> = [];
/** What the slot shows: one thing at a time (slotMachine.ts says which). */
export class SlotShown {
  #given: Given;
  #hold: SlotHold;
  #open = $state(false);
  /** The row leaves, and is still drawn. */
  closing = $state(false);
  #mounted = false;
  #last: SlotView = SLOT_EMPTY;
  #pushedBefore = false;
  #before: string | null = null;
  #drawnLast: SlotRowView | null = null;
  /** Ends the field's error now. */
  dropNote = () => {};
  view = $derived.by((): SlotView => {
    const hold = this.#hold,
      { own, results, link } = this.#given;
    void hold.released;
    const next = decide(
      {
        results: own ? results : [],
        link: own ? link : "hidden",
        needs: this.#needs,
      },
      this.#last,
      this.#open || hold.held(),
    );
    if (next.shown !== null) this.#pushedBefore = next.pushed;
    this.#last = next;
    return next;
  });
  key = $derived.by(() => this.view.shown);
  #result = $derived.by(() =>
    this.#given.own ? this.#snack(this.key) : undefined,
  );
  need = $derived.by(() => this.#needs.find((one) => one.id === this.key));
  /** The field's error in the detail of the row that you answer. It is over when its time ends, when a newer one comes,
   *  and when you send or go back. */
  #note = $derived.by(() => this.#snack(this.view.note));
  #noteId = $derived.by(() => this.#note?.id);
  opened = $derived.by(
    () => this.#open && this.need?.kind === "ask" && !!this.#props.card,
  );
  /** Another row, another request in it, or the card open or shut: the buttons under the finger are not the same. */
  #under = $derived.by(
    () => `${this.key} ${this.need?.about ?? ""} ${this.opened}`,
  );
  row = $derived.by((): SlotRowView | null => {
    const row = this.#plainRow();
    return row && pressedRow(row, (run) => this.#hold.press(run), this.left);
  });
  /** What leaves is drawn until it is gone. */
  drawn = $derived.by(() => {
    const { row } = this;
    if (row)
      this.#drawnLast = this.#note
        ? noteRow(row, this.#note, this.#props.t)
        : row;
    return this.#drawnLast;
  });
  /** The row that follows another one steps in; the first one opens (or covers) instead. */
  enter = $derived.by(() => {
    const swap = this.#before !== null && this.key !== null;
    this.#before = this.key;
    return swap;
  });
  #seen = $derived.by(() => this.#result?.id ?? this.#noteId ?? null);
  constructor(given: Given, hold: SlotHold) {
    this.#given = given;
    this.#hold = hold;
    $effect(() => {
      this.#mounted = true;
    });
    this.#endNote();
    $effect(() => {
      if (this.#open && this.need?.kind !== "ask") this.#open = false;
    });
    $effect.pre(() => {
      void this.#under;
      if (this.#mounted) hold.changed();
    });
    // The time of a result with a button runs only while it is here, and not under the finger.
    $effect(() => {
      if (!given.own) return;
      return snackbar.watch(this.#seen, hold.held);
    });
    this.#close();
  }
  get #props() {
    return this.#given.props;
  }
  get #needs() {
    return this.#props.needs ?? NONE;
  }
  #endNote() {
    $effect(() => {
      const id = this.#noteId;
      if (id === undefined) return;
      const drop = () => snackbar.dismiss({ id });
      this.dropNote = drop;
      return () => {
        if (this.dropNote === drop) this.dropNote = () => {};
        drop();
      };
    });
  }
  /** A short result covers the end of the conversation; what lasts pushes it, once. The row opens and shuts in 180 ms
   *  when it pushes the conversation; what covers it comes and goes at once. */
  #close() {
    $effect(() => {
      if (this.key !== null || !this.#mounted) return;
      if (
        (this.#props.place ?? "field") !== "field" ||
        !this.#pushedBefore ||
        prefersReducedMotion.current
      )
        return;
      this.closing = true;
      const end = setTimeout(() => (this.closing = false), PUSH_MS);
      return () => {
        clearTimeout(end);
        this.closing = false;
      };
    });
  }
  #snack(key: string | null) {
    return key === null
      ? undefined
      : this.#given.results.find((snack) => resultKey(snack.id) === key);
  }
  #plainRow(): SlotRowView | null {
    const { own, link } = this.#given,
      { t } = this.#props,
      { need } = this,
      result = this.#result;
    if (result) {
      const { id } = result;
      return resultRow(
        result,
        t,
        () => snackbar.retry(id),
        () => snackbar.dismiss({ id }),
      );
    }
    if (need)
      return need.kind === "ask"
        ? askRow(need, this.opened, this.#toggle, t)
        : need;
    return own && link !== "hidden" && linkKey(link) === this.key
      ? linkRow(link, t, retryConnection)
      : null;
  }
  #toggle = () => {
    this.#open = !this.opened;
  };
  left = () => {
    this.#open = false;
  };
  /** What the slot gives to the open request. */
  card: SlotCard = {
    fold: () => this.#hold.press(this.left),
    left: this.left,
    changed: () => this.#hold.changed(),
    early: () => this.#hold.early(),
  };
  get kind() {
    return this.#result ? "result" : (this.need?.kind ?? "link");
  }
  get failed() {
    return this.#result?.tone === "failed";
  }
  get role() {
    if (this.failed) return "alert";
    return this.need ? "group" : undefined;
  }
  /** A failure is an alert on its own row, or in its detail. */
  get said() {
    return this.row && !this.failed ? rowSaid(this.row) : "";
  }
}
