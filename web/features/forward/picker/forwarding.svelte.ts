import type { Translate } from "../../../lib/translate";
import type { ForwardDestination } from "../destinations";
import type { ForwardPort } from "../types";

/**
 * Takes the messages to the destination that you choose, one at a time. Sending opens the destination, so after it the
 * room that this came from can be gone: only `ongone` is called then, and `t` only for an error.
 */
export function createForwarding(
  deliver: (row: ForwardDestination) => ReturnType<ForwardPort["send"]>,
  ongone: () => void,
  t: () => Translate,
) {
  let busy = $state.raw(""),
    error = $state.raw("");
  return {
    /** The key of the destination that it is going to. */
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    clearError() {
      error = "";
    },
    reset() {
      busy = "";
      error = "";
    },
    async send(row: ForwardDestination) {
      if (busy) return;
      busy = row.key;
      error = "";
      const outcome = await deliver(row);
      busy = "";
      if (outcome.ok) ongone();
      else
        error =
          outcome.error === "file"
            ? t()("Não deu para encaminhar {name}.", {
                name: outcome.name ?? "",
              })
            : t()("Não deu para encaminhar.");
    },
  };
}
