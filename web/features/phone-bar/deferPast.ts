import type { PhoneLayer } from "./layers";

/** What goes somewhere else waits for what is open over the page: the file viewer's entry first, then the room's sheet
 *  and the layers of the phone's bottom bar. False: nothing is open, go now. */
export function deferPast(
  viewer: {
    closeUser(): void;
    deferNavigation(callback: () => void): boolean;
  },
  layout: { deferNavigation(callback: () => void): boolean },
  options: {
    current(): boolean;
    /** A file is open over the page. */
    fileOpen(): boolean;
    /** The bar's layer that is open now. */
    layer(): PhoneLayer | null;
    /** The composer that is open stays: what comes next is for it ("Responder"). */
    keepComposer?: boolean;
  },
  run: () => void,
): boolean {
  // A file over the composer: its entry is on top of the composer's, so it goes first, or the composer's stays behind.
  if (options.layer() && options.fileOpen()) viewer.closeUser();
  const past = (go: () => void) =>
    !(options.keepComposer && options.layer() === "compose") &&
    layout.deferNavigation(go);
  if (
    viewer.deferNavigation(() => {
      if (options.current() && !past(run)) run();
    })
  )
    return true;
  return past(run);
}
