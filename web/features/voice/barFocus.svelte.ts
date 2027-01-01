import type { VoiceBarProps } from "./types";

/** The row under the bar goes, and the focus with it: it goes to the bar's main action. Not while a finger holds. */
export function keepBarFocus(
  props: () => VoiceBarProps,
  root: () => HTMLElement | null,
) {
  function focus(action: string) {
    // On a touch screen the focus on a button shows its name over it: there it goes to the bar.
    if (window.matchMedia("(pointer: coarse)").matches)
      return root()?.focus({ preventScroll: true });
    root()
      ?.querySelector<HTMLElement>(`[data-voice-${action}]`)
      ?.focus({ preventScroll: true });
  }
  let phase: VoiceBarProps["view"]["phase"] | undefined;
  $effect(() => {
    const { phase: next, held } = props().view;
    if (held || next === phase) return;
    const first = phase === undefined || phase === "opening";
    phase = next;
    if (next === "paused") focus("play");
    else if (next === "recording") focus(first ? "send" : "pause");
  });
}

/** Esc pauses, and it is only the recording's: a dialog under it stays open. */
export function pauseOnEscape(props: () => VoiceBarProps) {
  const escape = (event: KeyboardEvent) => {
    const { view, recorder } = props();
    if (event.key !== "Escape" || view.phase !== "recording") return;
    event.preventDefault();
    event.stopPropagation();
    void recorder.pause();
  };
  $effect(() => {
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  });
}
