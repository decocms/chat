import { untrack } from "svelte";
import type { ComposerRest } from "./types";

/** A dialog that opens from the phone's composer, as a layer over it (phone-bar/layers.ts "dialog"): the system's Back
 *  closes the dialog, and the composer stays. Without the phone's bottom bar it does nothing. */
export function dialogLayer(
  rest: () => ComposerRest | undefined,
  open: () => boolean,
  close: () => void,
) {
  let mine = false;
  // A reload keeps the entry, not the dialog.
  $effect(() =>
    untrack(() => {
      if (rest()?.dialog && !open()) rest()?.ondialog?.(false);
    }),
  );
  $effect(() => {
    const now = open();
    untrack(() => {
      const to = rest();
      if (now === mine || !to || (now && to.on)) return;
      mine = now;
      to.ondialog?.(now);
    });
  });
  let was = false;
  $effect(() => {
    const now = !!rest()?.dialog;
    untrack(() => {
      if (was && !now && mine) {
        mine = false;
        if (open()) close();
      }
      was = now;
    });
  });
}
