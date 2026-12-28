/** Calls `ask` when the node comes into view (or near it). A new `key` (a page landed, the paging ended) looks again,
 *  so a short list fills the screen, also when the page added no row to it. With no next page the node is gone, so it
 *  never asks in a loop. The foot of a room's list and of the Inbox. */
export function nearEnd(
  node: HTMLElement,
  params: { ask: () => void; key: string },
) {
  let current = params;
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) current.ask();
    },
    { rootMargin: "0px 0px 240px 0px" },
  );
  observer.observe(node);
  return {
    update(next: { ask: () => void; key: string }) {
      const again = next.key !== current.key;
      current = next;
      if (!again) return;
      observer.unobserve(node);
      observer.observe(node);
    },
    destroy() {
      observer.disconnect();
    },
  };
}
/** The foot's loading row shows only while a page is on its way. Its place stays, so the list keeps its height, and
 *  the short wait hides no row between two pages that follow each other. */
export const FOOT_AT_REST = "invisible transition-[visibility] delay-100";
