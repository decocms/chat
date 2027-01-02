import type { ChatProps } from "../../../app/chatTypes";
import { dismissedProds, dismissProd, prodCardShown } from "../prodDismiss";
import { productionStatuses } from "../production";

/** The deploy card at the thread's end, with its × (prodDismiss.ts): hidden for this deploy, on this device; a new
 *  deploy shows it again. */
export function createProductionCard(props: () => ChatProps) {
  let dismissedNow = $state.raw<ReadonlySet<string> | null>(null);
  const me = () => props().room.me;
  const account = $derived.by(me);
  const dismissedHere = () => dismissedNow ?? dismissedProds(account);
  const dismissed = $derived.by(dismissedHere);
  const epic = () =>
    props().room.epics.find((one) => one.id === props().thread);
  const statusNow = () => productionStatuses(props().room).get(props().thread);
  const status = $derived.by(statusNow);
  return {
    /** The deploy, while its card is not dismissed. */
    get prod() {
      const prod = epic()?.prod;
      return prodCardShown(props().thread, prod, dismissed) ? prod : null;
    },
    /** You asked for changes after this deploy. */
    get changes() {
      return status === "changes";
    },
    dismiss() {
      const one = epic();
      if (one?.prod) dismissedNow = dismissProd(account, one.id, one.prod);
    },
  };
}
