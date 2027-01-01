import { tick } from "svelte";
import { roomFieldOpen } from "../model";
import type { OnboardingState } from "../session";

/** What has the focus when a step opens: a field, or "" for the dialog itself, not the search: the list is read first. */
function firstOf(view: OnboardingState) {
  if (!view.visible) return null;
  if (view.step === "welcome") return "#onboarding-name";
  return roomFieldOpen(view) ? "#onboarding-room" : "";
}
/** Gives each step its focus when it opens, and again when a button that went away or stopped (Entrar, Continuar) left
 *  the page with no focus. What the person types in keeps it. */
export function createStepFocus(
  props: () => { view: OnboardingState; content: HTMLElement | null },
) {
  const view = $derived(props().view);
  let given: string | null = null;
  $effect(() => {
    const first = firstOf(view);
    if (first === null) {
      given = null;
      return;
    }
    void tick().then(() => {
      const { content } = props();
      if (!content) return;
      // A button that stopped (Entrar, while it joins) has the focus only until the next frame.
      const held = document.activeElement;
      if (
        given === first &&
        content.contains(held) &&
        !held?.matches(":disabled")
      )
        return;
      given = first;
      const node = first ? content.querySelector<HTMLElement>(first) : content;
      node?.focus();
    });
  });
}
