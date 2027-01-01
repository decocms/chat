import type { ChatMessage } from "../../../app/chatTypes";
import type { Translate } from "../../../lib/translate";
import type { ForwardDestination } from "../destinations";
import type { ForwardPort } from "../types";

/** Takes the messages to the destination that you choose, one at a time. */
export function createForwarding(
  input: () => {
    port: ForwardPort;
    messages: readonly ChatMessage[];
    ranged: boolean;
    t: Translate;
    ongone: () => void;
  },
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
      const { port, messages, ranged } = input();
      const outcome = await port.send(row, messages, ranged);
      busy = "";
      const { t, ongone } = input();
      if (outcome.ok) ongone();
      else
        error =
          outcome.error === "file"
            ? t("Não deu para encaminhar {name}.", {
                name: outcome.name ?? "",
              })
            : t("Não deu para encaminhar.");
    },
  };
}
