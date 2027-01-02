import { createCell, type Reading } from "../../../lib/cell.svelte";

const MIRROR_KEY = "vb-call-mirror";
const kept = () => {
  try {
    return localStorage.getItem(MIRROR_KEY) === "1";
  } catch {
    return false;
  }
};
const cell = createCell(kept());
/** My own picture shown as in a mirror, for me only (the others get it as the camera takes it). Kept on this device;
 *  off unless the person turned it on. */
export const mirrored: Reading<boolean> = cell;
export function setMirrored(on: boolean) {
  cell.set(on);
  try {
    localStorage.setItem(MIRROR_KEY, on ? "1" : "0");
  } catch {
    // Private mode: it lasts until the page closes.
  }
}
