import { classify } from "../../optimistic";
import { newThreadId, quoteSnippet, threadTitle } from "../model";
import { startedThread } from "../threadUndo";
import type { MessageScene } from "./types";

/** "Criar thread" (Gimenes #4310): one click makes the thread and opens it. No title step: the title is the start of
 *  the message (rename it later). A thread from a message in main offers "Desfazer" for a few seconds. */
export function createThreading(props: () => MessageScene) {
  let error = $state.raw("");
  let busy = false;
  async function start() {
    if (busy) return;
    busy = true;
    error = "";
    const { message, vb, actions } = props();
    // One id per click: a retry of the same create (a lost answer) does not make a second thread.
    const id = newThreadId();
    const title =
      threadTitle(message.text ?? "") ||
      threadTitle(quoteSnippet(message, vb, vb.t("votação"))) ||
      vb.t("Thread");
    // Optimistic (root-room/session.ts): the room draws the thread as soon as the request goes, so it opens now, not
    // after the server's answer. A refused create takes it away again and brings you back to this message
    // (room-scope/controller.ts request).
    const outcome = actions.request({ t: "epic", title, from: message.id, id });
    actions.openThread?.(id);
    const answer = await outcome;
    busy = false;
    if (classify(answer) === "refused") {
      error = props().vb.t("Não deu para criar a thread.");
      return;
    }
    // From inside a thread the server also writes a line in main, and an undo would leave it there: no undo.
    if (answer.ok)
      startedThread.set(
        props().message.thread === "main" ? { id, at: Date.now() } : null,
      );
  }
  return {
    get error() {
      return error;
    },
    start: () => void start(),
  };
}
