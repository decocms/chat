/** Your answers, one at a time: the row that is on its way, and the one that did not go. */
export function createAnswering() {
  let busy = $state.raw<string | null>(null);
  let failed = $state.raw<string | null>(null);
  return {
    get busy() {
      return busy;
    },
    get failed() {
      return failed;
    },
    async answer(
      entry: { key: string; answer?: (yes: boolean) => Promise<void> },
      yes: boolean,
    ) {
      if (busy || !entry.answer) return;
      busy = entry.key;
      failed = null;
      try {
        await entry.answer(yes);
      } catch {
        failed = entry.key;
      } finally {
        busy = null;
      }
    },
  };
}
