import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import { failureText } from "../../snackbar/model";

/** "Apagar mensagem": asks first, and the question stays open with the reason when the room says no. */
export function createMessageRemoval(
  props: () => { message: ChatMessage; actions: ChatActions; vb: ChatBridge },
) {
  let asking = $state.raw(false),
    busy = $state.raw(false),
    error = $state.raw("");
  let active = true;
  $effect(() => () => {
    active = false;
  });
  async function confirm() {
    if (!active || busy) return;
    busy = true;
    error = "";
    const { actions, message } = props();
    const answer = await actions.request({ t: "msg.delete", id: message.id });
    if (!active) return;
    busy = false;
    // The room's reason in the person's words (snackbar/refusals.ts: "Você só pode apagar…"), never its own text.
    if (answer.ok) asking = false;
    else {
      // The question is closed if Back left it while it waited: it comes back with the reason.
      asking = true;
      error = props().vb.t(
        failureText(answer, "Não deu para apagar a mensagem."),
      );
    }
  }
  return {
    get asking() {
      return asking;
    },
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    ask() {
      error = "";
      asking = true;
    },
    setAsking(value: boolean) {
      asking = value;
    },
    confirm: () => void confirm(),
  };
}
