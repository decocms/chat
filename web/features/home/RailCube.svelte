<script lang="ts">
  import { mountRailCube, type RailCube } from "./cube";
  /**
   * The rail's home mark: the agent's cube, small. It stands still, and turns
   * slowly while `working` (an agent is busy in one of your rooms). Reduced
   * motion keeps it still. The tile is a little larger than the 36px button:
   * the shader leaves room around the cube, so this way it fills the button.
   *
   * The canvas is a strip of RAIL_FRAMES tiles (one turn, `w-[9600%]`: keep it
   * equal to RAIL_FRAMES × 100%) that a compositor animation moves. The tile is
   * its own layer and contains its paint, so the turn never makes the page
   * recalculate styles or paint, and it does not wake the main thread.
   */
  let { working = false }: { working?: boolean } = $props();
  let canvas = $state.raw<HTMLCanvasElement | null>(null),
    cube = $state<RailCube | null>(null);
  $effect(() => {
    if (!canvas) return;
    const strip = canvas;
    let mounted: RailCube | undefined;
    const wait = requestIdleCallback(() => {
      mounted = mountRailCube(
        strip,
        Math.round(36 * (globalThis.devicePixelRatio || 1)),
      );
      cube = mounted;
    });
    return () => {
      cancelIdleCallback(wait);
      mounted?.stop();
      cube = null;
    };
  });
  $effect(() => {
    cube?.spin(working);
  });
</script>

<span
  aria-hidden="true"
  class="pointer-events-none absolute -inset-1.5 isolate size-12 overflow-hidden [contain:strict]"
  ><canvas
    bind:this={canvas}
    data-rail-cube
    data-working={working ? "" : undefined}
    class="block h-full w-[9600%] max-w-none will-change-transform"
  ></canvas></span
>
