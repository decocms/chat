import { snackbar } from "../../snackbar/store";
import type { DoneWait } from "../../waits/doneAction";
import type { ComposerProps } from "../types";

const UNDO_MS = 5_000;
/** ✓ Feito: the wait leaves every list at once (`hideWait`, the state module's `resolve`), and goes to the server when
 *  "Desfazer" goes: its time ended, ✕, a second ✓ Feito, or you left the thread. */
export class WaitsDone {
  #props: ComposerProps;
  #undo: number | undefined;
  #cleared = $state.raw<readonly string[]>([]);
  constructor(props: ComposerProps) {
    this.#props = props;
  }
  /** It left with ✓ Feito: an agent that stopped, by its key. */
  has(key: string) {
    return this.#cleared.includes(key);
  }
  /** "Desfazer" goes, and the wait goes to the server now. */
  settle = () => {
    if (this.#undo !== undefined) snackbar.dismiss({ id: this.#undo });
    this.#undo = undefined;
  };
  /** `key`: what else shows it (an agent that stopped, from the room's acks) leaves with it. */
  finish(wait: DoneWait, key?: string) {
    this.settle();
    if (key) this.#cleared = [...this.#cleared, key];
    const back = () => {
      this.#cleared = this.#cleared.filter((one) => one !== key);
    };
    const { hideWait, vb } = this.#props,
      hold = hideWait?.(wait.ref),
      // This room's resolve: the composer may show another room when Desfazer's time is up.
      { resolveWait } = this.#props;
    this.#undo = snackbar.notice(
      vb.t("Feito"),
      UNDO_MS,
      {
        label: vb.t("Desfazer"),
        run: () => {
          back();
          hold?.settle("refused");
        },
      },
      {
        tone: "done",
        onend: () =>
          void Promise.resolve(resolveWait?.(wait.ref)).then((ok) => {
            if (!ok) back();
            hold?.settle(ok ? "ok" : "refused");
          }),
      },
    );
  }
}
