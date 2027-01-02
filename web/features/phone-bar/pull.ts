import { pullDrawer, type DrawerPull } from "../../lib/studio/drawer";

/** How far a finger goes up before it is a pull and not a tap: a tap on a button of the bar can move a little. */
const PULL_PX = 10;

/** A pull up on the bar or on its handle opens the drawer, which follows the finger from there (lib/studio/drawer.ts). A
 *  tap stays a tap. It listens to the page only while a finger is down on it. */
export function pullsUp(node: HTMLElement, open: () => void) {
  let run = open,
    from: DrawerPull | null = null,
    stop: AbortController | null = null;
  const win = node.ownerDocument.defaultView!;
  const end = () => {
    stop?.abort();
    stop = null;
    from = null;
    pullDrawer(null);
  };
  const move = (event: PointerEvent) => {
    if (!from || event.pointerId !== from.id) return;
    const up = from.y - event.clientY,
      across = Math.abs(event.clientX - from.x);
    if (Math.max(Math.abs(up), across) < PULL_PX) return;
    const pull = from;
    from = null;
    if (up <= across) return end();
    pullDrawer(pull);
    run();
  };
  const gone = (event: PointerEvent) => {
    if (!from || event.pointerId === from.id) end();
  };
  const down = (event: PointerEvent) => {
    if (stop || event.button !== 0 || !event.isPrimary) return;
    from = {
      id: event.pointerId,
      node,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      touch: event.pointerType === "touch",
    };
    stop = new AbortController();
    const { signal } = stop;
    win.addEventListener("pointermove", move, { signal });
    win.addEventListener("pointerup", gone, { signal });
    win.addEventListener("pointercancel", gone, { signal });
  };
  node.addEventListener("pointerdown", down);
  return {
    update(next: () => void) {
      run = next;
    },
    destroy() {
      end();
      node.removeEventListener("pointerdown", down);
    },
  };
}
