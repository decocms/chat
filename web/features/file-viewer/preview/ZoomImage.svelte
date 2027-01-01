<script lang="ts">
  import { isFitted, pan, toggle, zoomTo, type ZoomView } from "../zoom";
  import { zoomStyle } from "../zoomStyle";
  import { createFit } from "./fit.svelte";
  /** The full-screen image (Gimenes #5961): it fills its box, zooms with the wheel, a pinch or a click, and pans. */
  let {
    src,
    alt,
    zoom = $bindable(),
    onready,
    onerror,
  }: {
    src: string;
    alt: string;
    /** Bound, so the title bar has the buttons. */
    zoom: ZoomView;
    onready: () => void;
    onerror: () => void;
  } = $props();
  let stage = $state.raw<HTMLDivElement>(),
    image = $state.raw<HTMLImageElement>(),
    drag = $state.raw<{ x: number; y: number; moved: boolean } | null>(null);
  const fit = createFit(() => ({ stage }), {
    get current() {
      return zoom;
    },
    set current(next) {
      zoom = next;
    },
  });
  // A file you left stops loading.
  $effect(() => {
    const node = image;
    return () => node?.removeAttribute("src");
  });
  /** Where the pointer is, from the middle of the box. */
  const point = ({ clientX, clientY }: MouseEvent): [number, number] => {
    const rect = stage?.getBoundingClientRect();
    if (!rect) return [0, 0];
    return [
      clientX - rect.left - rect.width / 2,
      clientY - rect.top - rect.height / 2,
    ];
  };
  function zoomByWheel(event: WheelEvent) {
    event.preventDefault();
    // A trackpad pinch arrives as a wheel with ctrlKey and small deltas.
    const step = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
    zoom = zoomTo(zoom, zoom.scale * step, ...point(event));
  }
  function startDrag(event: PointerEvent) {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, moved: false };
    stage?.setPointerCapture(event.pointerId);
  }
  function panImage({ clientX: x, clientY: y }: PointerEvent) {
    if (!drag) return;
    const dx = x - drag.x,
      dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag = { x, y, moved: true };
    zoom = pan(zoom, dx, dy);
  }
  /** A press that did not drag is a click: zoom in there, or back to fit. */
  function endDrag(event: PointerEvent) {
    const moved = drag?.moved;
    drag = null;
    if (!moved) zoom = toggle(zoom, ...point(event));
  }
  const cancelDrag = () => (drag = null);
  function loaded() {
    fit.loaded(image);
    onready();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the title bar has the zoom buttons and the keys + − 0) -->
<div
  bind:this={stage}
  data-image-stage
  class={[
    "relative min-h-0 flex-1 touch-none overflow-hidden select-none",
    isFitted(zoom) ? "cursor-zoom-in" : "cursor-grab active:cursor-grabbing",
  ]}
  onwheel={zoomByWheel}
  onpointerdown={startDrag}
  onpointermove={panImage}
  onpointerup={endDrag}
  onpointercancel={cancelDrag}
>
  <img
    bind:this={image}
    {src}
    {alt}
    width={fit.width || undefined}
    height={fit.height || undefined}
    draggable="false"
    onload={loaded}
    {onerror}
    use:zoomStyle={{ view: zoom, width: fit.width }}
    class={[
      "absolute top-1/2 left-1/2 block w-(--zoom-w) max-w-none origin-center [transform:translate(calc(-50%_+_var(--zoom-x)),calc(-50%_+_var(--zoom-y)))_scale(var(--zoom-s))]",
      fit.settled && !drag && "transition-transform duration-150 ease-out",
      !fit.width && "invisible",
    ]}
  />
</div>
