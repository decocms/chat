import { untrack } from "svelte";
import {
  aboveKeyboard,
  startDrawerMotion,
  type DrawerContext,
  type DrawerMotion,
  type DrawerSide,
} from "./drawer";

/**
 * The engine of a drawer for as long as its parts are on the page: it follows what the owner says (`drawer.open`),
 * and a finger that closes it asks the owner. Call it while the component starts.
 */
export function followDrawer(
  drawer: DrawerContext,
  parts: {
    side: () => DrawerSide;
    panel: () => HTMLElement | null;
    scrim: () => HTMLElement | null;
    surface: () => HTMLElement | null;
    /** The shadow of a drawer that grows from a bar; none for the others. */
    lift: () => HTMLElement | null;
    presented: (shown: boolean) => void;
  },
) {
  let motion: DrawerMotion | null = null;
  $effect(() => {
    const panel = parts.panel(),
      scrim = parts.scrim(),
      surface = parts.surface(),
      lift = parts.lift();
    if (!(panel && scrim && surface)) return;
    const engine = startDrawerMotion({
      side: parts.side,
      panel,
      scrim,
      surface,
      growing: lift ? { surface, lift } : undefined,
      request: (open) => {
        if (!open) drawer.close();
      },
      presented: parts.presented,
    });
    motion = engine;
    untrack(() => engine.sync(drawer.open()));
    return () => {
      engine.dispose();
      if (motion === engine) motion = null;
    };
  });
  // A bottom drawer follows the phone's keyboard up, so its field stays in sight (Gui #9303).
  $effect(() => {
    const panel = parts.panel();
    if (parts.side() === "bottom" && panel) return aboveKeyboard(panel);
  });
  $effect(() => {
    const open = drawer.open();
    motion?.sync(open);
  });
}
