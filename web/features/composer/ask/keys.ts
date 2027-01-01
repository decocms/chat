import type { AskCardProps } from "../AskCard.svelte";
import { pressKey } from "../slotMachine";
import type { AskSlider } from "./slider.svelte";

const DIALOG =
  'dialog[open],[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]';

/** The key belongs to something else: a dialog, or whatever has the focus outside the slot. */
function blocked(event: KeyboardEvent, slot: HTMLElement | null | undefined) {
  const target = event.target;
  if (document.querySelector(DIALOG)) return true;
  if (!(target instanceof HTMLElement)) return false;
  if (slot?.contains(target)) return false;
  // Keys belong to the request only from inside it, or when nothing else has the focus.
  return target !== document.body && target !== document.documentElement;
}
/** What the key does now, or null: it is not for the request. */
function actionOf(event: KeyboardEvent, slider: AskSlider) {
  const { answers, focus } = slider,
    { key } = event,
    count = answers.rows.length;
  if (slider.on && (key === "ArrowLeft" || key === "ArrowRight"))
    return () => slider.step(key === "ArrowRight" ? 1 : -1);
  if (slider.reviewing)
    return key === "Enter" && answers.some ? answers.sendAll : null;
  if (/^[1-9]$/.test(key) && Number(key) <= count)
    return () => answers.choose(Number(key) - 1);
  if (key === "ArrowDown" || key === "ArrowUp")
    return () =>
      void focus.option(
        (focus.at + (key === "ArrowDown" ? 1 : count - 1)) % count,
        count,
      );
  if (key !== "Enter" || event.shiftKey) return null;
  const target = event.target;
  // A focused control other than an option (a tab, Enviar, Enviar tudo) does its own Enter.
  return target instanceof HTMLElement &&
    focus.slot?.contains(target) &&
    !target.hasAttribute("data-ask-option")
    ? null
    : () => answers.choose(focus.at);
}
/** The keys of the open request: 1–9, the arrows, Enter and Esc. Never while you type. */
export const askKeys =
  (slider: AskSlider, props: Pick<AskCardProps, "onfold" | "early">) =>
  (event: KeyboardEvent) => {
    const { focus } = slider;
    if (
      !focus.root?.isConnected ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      blocked(event, focus.slot)
    )
      return;
    // As the slot does for a key pressed inside it (ComposerSlot): this one had the focus nowhere.
    const tooSoon = pressKey(event.key) && (event.repeat || props.early());
    const act =
      event.key === "Escape"
        ? props.onfold
        : tooSoon
          ? () => {}
          : actionOf(event, slider);
    if (!act) return;
    event.preventDefault();
    act();
  };
