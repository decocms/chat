import { fitted, isFitted, toggle, zoomTo, type ZoomView } from "./zoom";

/** The zoom of the image on the full-screen stage (Gimenes #5961), which the title bar, the keys and the image itself
 *  change. It starts again at each file (`file`); only an image has one. */
export function createZoom(
  props: () => { file: string | undefined; image: boolean },
) {
  let view = $state.raw<ZoomView | undefined>();
  // Primitives, so the reset runs when the file changes, not on each store update (a room message reset the zoom).
  const file = $derived(props().file),
    image = $derived(props().image);
  $effect(() => {
    void file;
    view = image ? fitted(1) : undefined;
  });
  return {
    get view() {
      return view;
    },
    set view(next) {
      view = next;
    },
    by(factor: number) {
      if (view) view = zoomTo(view, view.scale * factor);
    },
    fit() {
      if (view) view = fitted(view.fit);
    },
    toggle() {
      if (view) view = toggle(view);
    },
    get fitted() {
      return !view || isFitted(view);
    },
  };
}
export type Zoom = ReturnType<typeof createZoom>;
