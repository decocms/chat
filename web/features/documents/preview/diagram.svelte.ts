import { untrack } from "svelte";
import type { RichContext, RichNode } from "../../rich-text/types";
import { renderDiagram } from "../mermaid";

/** A Mermaid source drawn to fit its box. It draws again when the source, its room or the width (in steps of 64 px)
 *  changes; only the last drawing asked for counts. */
export function createDiagram(
  props: () => { source: string; context: RichContext },
  instance: string,
) {
  let host = $state.raw<HTMLElement>(),
    width = $state.raw(0),
    nodes = $state.raw<RichNode[]>([]),
    phase = $state.raw<"loading" | "ready" | "error">("loading"),
    revision = 0;
  $effect(() => {
    const box = host;
    if (!box) return;
    const measure = () => {
      const value = box.clientWidth;
      width = value > 0 ? Math.max(64, Math.floor(value / 64) * 64) : 0;
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(box);
    return () => observer.disconnect();
  });
  // A room event gives a new context with the same words: it does not draw again.
  const drawing = $derived.by(() => {
    const { source, context } = props();
    const { room, pageUrl, idPrefix } = context;
    return JSON.stringify([source, room.id, room.me, pageUrl, idPrefix]);
  });
  async function draw(available: number) {
    const ticket = ++revision;
    const { source, context } = props();
    const idPrefix = `${context.idPrefix}-${instance}`;
    phase = "loading";
    try {
      const value = await renderDiagram(
        source,
        { ...context, idPrefix },
        available - 32,
      );
      if (ticket !== revision) return;
      nodes = value;
      phase = "ready";
    } catch {
      if (ticket !== revision) return;
      nodes = [];
      phase = "error";
    }
  }
  $effect(() => {
    void drawing;
    const available = width;
    if (!host || available === 0) return;
    untrack(() => void draw(available));
    return () => {
      revision++;
    };
  });
  return {
    get host() {
      return host;
    },
    set host(next) {
      host = next;
    },
    get nodes() {
      return nodes;
    },
    get phase() {
      return phase;
    },
  };
}
