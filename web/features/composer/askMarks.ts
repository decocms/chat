import { createCell, type Reading } from "../../lib/cell.svelte";

/** What you marked in a question of your Claude and did not send: the options, and the answer kept for "Enviar tudo". */
export type AskMark = { picked: readonly number[]; answer?: string };
export const NO_MARK: AskMark = { picked: [] };
/** The marks, one per question. They stay when the card folds, when another state takes the slot, when a send fails and
 *  when you go to another thread. Only an answer that the room took, or "Fechar sem responder", ends one. */
export function createAskMarks() {
  const state = createCell<Readonly<Record<string, AskMark>>>({});
  return {
    state: state as Reading<Readonly<Record<string, AskMark>>>,
    set: (key: string, mark: Partial<AskMark>) =>
      state.update((all) => ({
        ...all,
        [key]: { ...(all[key] ?? NO_MARK), ...mark },
      })),
    clear: (key: string) =>
      state.update((all) => {
        if (!(key in all)) return all;
        const { [key]: _, ...rest } = all;
        return rest;
      }),
  };
}
export const askMarks = createAskMarks();
export const askMarkKey = (me: string, room: string, ask: number) =>
  `${me}/${room}/${ask}`;
