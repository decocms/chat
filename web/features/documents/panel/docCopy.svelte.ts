import { copyChatText } from "../../chat/clipboard";

/** The doc's text in the clipboard, and how the last copy went, for 1.5 s. */
export function createDocumentCopy(text: () => string) {
  let outcome = $state.raw<"idle" | "done" | "failed">("idle"),
    sequence = 0,
    reset: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    sequence++;
    clearTimeout(reset);
  };
  $effect(() => stop);
  return {
    get outcome() {
      return outcome;
    },
    async run() {
      stop();
      const ticket = sequence;
      outcome = "idle";
      const result = await copyChatText(text()).then(
        () => "done" as const,
        () => "failed" as const,
      );
      if (ticket !== sequence) return;
      outcome = result;
      reset = setTimeout(() => (outcome = "idle"), 1500);
    },
  };
}
export type DocumentCopy = ReturnType<typeof createDocumentCopy>;
