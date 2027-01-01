/** The controls of a folded message that its fold clips are inert (no focus, no clicks) until they are fully in view.
 *  `onlost`: a control with the focus is clipped now. Returns the cleanup, which gives every control back. Plain DOM
 *  work with no Svelte state: the message is not drawn again by what it keeps here. */
export function holdClippedControls(
  body: HTMLElement,
  root: HTMLElement,
  interactive: string,
  onlost: () => void,
): () => void {
  const observedControls = new Set<Element>();
  const blocked = new Set<Element>();
  const release = (node: Element) => {
    if (blocked.delete(node)) node.removeAttribute("inert");
  };
  const block = (node: Element) => {
    if (node.hasAttribute("inert")) return;
    node.setAttribute("inert", "");
    blocked.add(node);
  };
  let visibility: IntersectionObserver | undefined;
  const reconcile = () => {
    const controls = new Set(body.querySelectorAll(interactive));
    for (const node of observedControls) {
      if (controls.has(node)) continue;
      visibility?.unobserve(node);
      observedControls.delete(node);
      release(node);
    }
    for (const control of controls) {
      if (observedControls.has(control)) continue;
      if (typeof IntersectionObserver !== "undefined") {
        visibility ??= new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const node = entry.target;
              if (!observedControls.has(node)) continue;
              if (entry.isIntersecting && entry.intersectionRatio === 1) {
                release(node);
                continue;
              }
              if (node.contains(body.ownerDocument.activeElement)) onlost();
              if (node instanceof HTMLMediaElement && !node.paused)
                node.pause();
              block(node);
            }
          },
          { root, threshold: 1 },
        );
        visibility.observe(control);
      }
      // New controls wait for the clip report. Keep an existing focus until the report says it is clipped.
      if (!control.contains(body.ownerDocument.activeElement)) block(control);
      observedControls.add(control);
    }
  };
  reconcile();
  // A card can replace controls at the same height.
  const changes = new MutationObserver(reconcile);
  changes.observe(body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["tabindex", "controls", "contenteditable", "role"],
  });
  return () => {
    changes.disconnect();
    visibility?.disconnect();
    observedControls.clear();
    for (const node of blocked) release(node);
  };
}
