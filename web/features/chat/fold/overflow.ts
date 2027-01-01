// The chat can show 300 rows. Share their resize observer, and release its targets as the window moves.
let observer: ResizeObserver | undefined;
let observed = 0;
const measures = new WeakMap<Element, (entry: ResizeObserverEntry) => void>();
/** Says whether the content is taller than the limit, now and each time one of the two changes. */
export function observeOverflow(
  content: HTMLElement,
  limit: HTMLElement,
  changed: (overflows: boolean) => void,
) {
  observer ??= new ResizeObserver((entries) => {
    for (const entry of entries) measures.get(entry.target)?.(entry);
  });
  let bodySize: number | undefined;
  let capSize: number | undefined;
  const measure = (entry: ResizeObserverEntry) => {
    const size =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    if (entry.target === content) bodySize = size;
    else capSize = size;
    if (bodySize !== undefined && capSize !== undefined)
      changed(bodySize > capSize);
  };
  for (const node of [content, limit]) {
    measures.set(node, measure);
    observer.observe(node, { box: "border-box" });
  }
  observed++;
  return () => {
    for (const node of [content, limit]) {
      observer?.unobserve(node);
      measures.delete(node);
    }
    if (!--observed) {
      observer?.disconnect();
      observer = undefined;
    }
  };
}
