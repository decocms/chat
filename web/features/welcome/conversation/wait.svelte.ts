/** What you did on the prompt's card while you wait for your agent. The card can go (a computer of yours comes online)
 *  and come back: you copied the prompt once. */
export function createWait() {
  let copied = $state.raw<"idle" | "done" | "failed">("idle"),
    helpOpen = $state.raw(false);
  return {
    get copied() {
      return copied;
    },
    set copied(next) {
      copied = next;
    },
    /** "Não apareceu?" is open. */
    get helpOpen() {
      return helpOpen;
    },
    set helpOpen(next) {
      helpOpen = next;
    },
  };
}
export type Wait = ReturnType<typeof createWait>;
