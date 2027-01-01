import { dialogLayer } from "../restDialog.svelte";
import type { ComposerProps } from "../types";

/** "Criar votação" over the form: it closes with Back on a phone, and when the form is hidden. */
export class PollDialogState {
  open = $state(false);
  constructor(props: ComposerProps) {
    $effect(() => {
      if (props.hidden) this.open = false;
    });
    dialogLayer(
      () => props.rest,
      () => this.open,
      () => {
        this.open = false;
      },
    );
  }
  show = () => {
    this.open = true;
  };
}
