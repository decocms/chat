import { untrack } from "svelte";
import { fitScale, fitted, type ZoomView } from "../zoom";

/** The image's own size against its box: it fits again when either changes (a window resize, the image loaded). */
export function createFit(
  props: () => { stage: HTMLElement | undefined },
  zoom: { current: ZoomView },
) {
  let natural = $state.raw({ width: 0, height: 0 }),
    box = $state.raw({ width: 0, height: 0 }),
    settled = $state.raw(false);
  $effect(() => {
    const fit = fitScale(box, natural);
    if (Math.abs(untrack(() => zoom.current).fit - fit) > 0.001)
      zoom.current = fitted(fit);
  });
  $effect(() => {
    const { stage } = props();
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      box = { width, height };
    });
    observer.observe(stage);
    return () => observer.disconnect();
  });
  return {
    /** The image's own size; 0 until it loads. */
    get width() {
      return natural.width;
    },
    get height() {
      return natural.height;
    },
    get settled() {
      return settled;
    },
    loaded(image: HTMLImageElement | undefined) {
      natural = {
        width: image?.naturalWidth ?? 0,
        height: image?.naturalHeight ?? 0,
      };
      // Animate zoom changes only after the first fit is painted: else the image shrinks from its own size.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => (settled = true)),
      );
    },
  };
}
