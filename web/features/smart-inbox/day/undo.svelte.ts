import {
  sendUndo,
  UNDO_FAILED_MS,
  UNDO_MS,
  undoStep,
  type BriefRow,
  type InboxBriefPort,
  type Receipt,
  type UndoStep,
} from "../brief";

type Undo = {
  id: number;
  row: BriefRow;
  did: Receipt["did"];
  step: UndoStep;
  state: "ready" | "sending" | "failed";
};

/** "Desfazer" (5 s, mock v9): the last action of one row, on the server already, sent back (brief.ts undoStep). A
 *  refusal stays with "Não deu para desfazer." and "Tentar de novo". */
export class UndoLast {
  current = $state.raw<Undo | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #ids = 0;
  #port: () => InboxBriefPort;
  #undone: (key: string) => void;
  /** `undone`: the row is open again on the server. */
  constructor(port: () => InboxBriefPort, undone: (key: string) => void) {
    this.#port = port;
    this.#undone = undone;
    const stop = () => clearTimeout(this.#timer);
    $effect(() => stop);
  }
  #leaveIn(ms: number) {
    clearTimeout(this.#timer);
    const id = this.current?.id;
    this.#timer = setTimeout(() => {
      if (this.current?.id === id && this.current?.state !== "sending")
        this.current = null;
    }, ms);
  }
  offer(row: BriefRow, did: Receipt["did"]) {
    const step = undoStep(did, row.thread);
    if (!step || (step.t === "undismiss" && !this.#port().undismiss)) {
      this.close();
      return;
    }
    this.current = { id: ++this.#ids, row, did, step, state: "ready" };
    this.#leaveIn(UNDO_MS);
  }
  close = () => {
    clearTimeout(this.#timer);
    this.current = null;
  };
  run = async () => {
    const undo = this.current;
    if (!undo || undo.state === "sending") return;
    clearTimeout(this.#timer);
    this.current = { ...undo, state: "sending" };
    const ok = await sendUndo(this.#port(), undo.row, undo.step);
    const here = this.current?.id === undo.id;
    if (ok) {
      if (here) this.current = null;
      this.#undone(undo.row.key);
    } else if (here) {
      this.current = { ...undo, state: "failed" };
      this.#leaveIn(UNDO_FAILED_MS);
    }
  };
}
