import { afterPaint } from "../../lib/afterPaint";
import {
  darkTheme,
  mountRailCube,
  onThemeChange,
  RAIL_FRAMES,
  type RailCube,
} from "./cube";
import { keepCube, showKeptCube } from "./railCubePicture";

/**
 * Starts the rail's cube. The shader takes about 45 ms to compile, so it waits until the page is painted and idle, and
 * the picture of the last start is there until then. With no picture of it, the cube is drawn at once: the rail never
 * has an empty place. `ready` gets the cube that can turn. Returns what stops it, also before it started.
 */
export function startRailCube(
  strip: HTMLCanvasElement,
  size: number,
  ready: (cube: RailCube) => void,
  mount = mountRailCube,
): () => void {
  let cube: RailCube | null = null,
    cancel = () => {};
  const start = () => {
    cancel();
    cube = mount(strip, size);
    // No WebGL now: what is there stays.
    if (!cube) return;
    cancel = afterPaint(() => keepCube(strip, size, darkTheme()));
    ready(cube);
  };
  if (showKeptCube(strip, size, RAIL_FRAMES, darkTheme())) {
    const stopWait = afterPaint(start),
      // The picture has the colours of one theme.
      stopTheme = onThemeChange(start);
    cancel = () => {
      stopWait();
      stopTheme();
    };
  } else start();
  return () => {
    cancel();
    cube?.stop();
  };
}
