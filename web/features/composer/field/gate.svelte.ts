import type { ChatFieldProps } from "./types";

const OPEN_DIALOG =
  '[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"],dialog[open]';
/** Whether the box can act. */
export class FieldGate {
  root = $state.raw<HTMLFormElement | null>(null);
  /** False once the box is gone. */
  active = true;
  #props: ChatFieldProps;
  constructor(props: ChatFieldProps) {
    this.#props = props;
    $effect(() => () => {
      this.active = false;
    });
  }
  /** `enabled` goes first: the room's fence must run before any of its live props are read. */
  ok = () =>
    this.active &&
    this.#props.enabled() &&
    !this.#props.disabled &&
    !!this.root?.isConnected;
  /** A dialog over this box. The one that holds it ("Nova thread") is not over it. */
  covered = () =>
    [...document.querySelectorAll(OPEN_DIALOG)].some(
      (dialog) => !this.root || !dialog.contains(this.root),
    );
}
