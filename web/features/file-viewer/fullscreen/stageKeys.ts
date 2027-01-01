import type { Zoom } from "../zoom.svelte";

/** The stage's keys: + − 0 for the zoom, ← → for the file before and after. */
export const stageKeys =
  (zoom: Zoom, go: (step: number) => void) => (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const act: Record<string, () => void> = {
      "+": () => zoom.by(1.25),
      "=": () => zoom.by(1.25),
      "-": () => zoom.by(0.8),
      "0": () => zoom.fit(),
      ArrowLeft: () => go(-1),
      ArrowRight: () => go(1),
    };
    const run = act[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  };
