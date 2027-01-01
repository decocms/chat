import { copyChatText } from "../chat/clipboard";

/** What the last "Copiar link" did, shown under the list for a moment (a failure stays until the next copy). */
export function createCopyNotice() {
  let result = $state.raw<"copied" | "failed" | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sequence = 0;
  return {
    get result() {
      return result;
    },
    async copy(text: string) {
      const token = ++sequence;
      clearTimeout(timer);
      result = null;
      try {
        await copyChatText(text);
        if (token !== sequence) return;
        result = "copied";
        navigator.vibrate?.(15);
        timer = setTimeout(() => {
          if (token === sequence) result = null;
        }, 2500);
      } catch {
        if (token === sequence) result = "failed";
      }
    },
    /** The list is gone: a copy still on its way shows nothing. */
    dispose() {
      sequence++;
      clearTimeout(timer);
    },
  };
}
