import type { ChatSurface } from "./controller";
/** Hover-only elements (`data-chat-hover-only`, the floating message toolbar): their mount does not move the reader. */
const HOVER_ONLY = "[data-chat-hover-only]";
function hoverOnly(record: MutationRecord) {
  const inside = (node: Node) =>
    node.nodeType === 1
      ? (node as Element).closest(HOVER_ONLY) !== null
      : node.parentElement?.closest(HOVER_ONLY) != null;
  if (record.type !== "childList") return inside(record.target);
  const nodes = [...record.addedNodes, ...record.removedNodes];
  // A removed node is detached, so it is checked by its own attribute (closest() includes the node itself).
  return (
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        inside(record.target) ||
        (node.nodeType === 1 && (node as Element).matches(HOVER_ONLY)) ||
        // Svelte anchors and whitespace around the toolbar block.
        (node.nodeType !== 1 && !node.textContent?.trim()),
    )
  );
}
/** A person uses the page. */
const USES = ["pointerdown", "wheel", "keydown"] as const;
/** How far from the chat's middle a revealed message may sit and still count as centered (px). */
const CENTER_SLACK = 24;
// The author header can disappear when the previous page ends with a message from the same author.
function readingTop(row: HTMLElement) {
  const content = row.querySelector<HTMLElement>(
    "[data-message-body] > :not([data-message-head])",
  );
  return (
    content?.getClientRects().length ? content : row
  ).getBoundingClientRect().top;
}
/** Scroll/measurement interop only: no first-party style or DOM presentation builder. */
export function createChatSurface(element: HTMLElement): ChatSurface {
  const reducedMotion = () =>
    !!element.ownerDocument.defaultView?.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
  const visible = () =>
    element.isConnected &&
    element.clientHeight > 0 &&
    element.getClientRects().length > 0;
  // How far the messages are drawn from their place now: a phone's page that takes the place of its picture slides them
  // there for a moment (KeptThread.svelte `settle`). A scroll position that has the slide in it is wrong when it ends.
  const slide = () => {
    const timeline = element.firstElementChild,
      transform =
        timeline &&
        element.ownerDocument.defaultView?.getComputedStyle(timeline).transform;
    return transform && transform !== "none"
      ? new DOMMatrixReadOnly(transform).m42
      : 0;
  };
  return {
    connected: visible,
    metrics: () => ({
      top: element.scrollTop,
      height: element.scrollHeight,
      client: element.clientHeight,
    }),
    top(value) {
      if (visible()) element.scrollTop = value;
    },
    anchor(edge = "first") {
      if (!visible()) return undefined;
      const frame = element.getBoundingClientRect();
      const rows = element.querySelectorAll<HTMLElement>("[data-chat-message]");
      for (let i = 0; i < rows.length; i++) {
        const row = rows[edge === "last" ? rows.length - 1 - i : i];
        const box = row.getBoundingClientRect();
        if (box.bottom <= frame.top || box.top >= frame.bottom) continue;
        const id = Number(row.dataset.chatMessage);
        if (Number.isSafeInteger(id) && id > 0)
          return { id, offset: readingTop(row) - frame.top - slide() };
      }
      return undefined;
    },
    offset(id) {
      const row = element.querySelector<HTMLElement>(
        `[data-chat-message="${id}"]`,
      );
      return visible() && row
        ? readingTop(row) - element.getBoundingClientRect().top - slide()
        : undefined;
    },
    divider() {
      const line = element.querySelector<HTMLElement>("[data-unread-divider]");
      return visible() && line
        ? line.getBoundingClientRect().top -
            element.getBoundingClientRect().top -
            slide()
        : undefined;
    },
    end(near = false) {
      if (!visible()) return;
      if (reducedMotion()) {
        element.scrollTo({ top: element.scrollHeight, behavior: "instant" });
        return;
      }
      // From far up, as WhatsApp: at once to one screen above the newest message, then a short glide down.
      const client = element.clientHeight,
        last = element.scrollHeight - client;
      if (!near && last - element.scrollTop > client * 2)
        element.scrollTop = last - client;
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    },
    message(id) {
      const target = element.querySelector<HTMLElement>(`#m${id}`);
      return target
        ? {
            reveal(instant = false) {
              if (
                !visible() ||
                !target.isConnected ||
                !element.contains(target)
              )
                return;
              // The first scroll uses the expanded geometry. An instant settle must not undo a fold the reader made.
              if (!instant) {
                const ViewEvent =
                  element.ownerDocument.defaultView?.CustomEvent ?? CustomEvent;
                target.dispatchEvent(new ViewEvent("vb:message-unfold"));
              }
              target.scrollIntoView({
                block: "center",
                behavior: instant || reducedMotion() ? "instant" : "smooth",
              });
            },
            centered() {
              if (!visible() || !target.isConnected) return true;
              const box = target.getBoundingClientRect(),
                frame = element.getBoundingClientRect(),
                offset =
                  box.top + box.height / 2 - (frame.top + frame.height / 2),
                room = element.scrollHeight - element.clientHeight;
              // As close as the scroll goes: a message near either end of the history cannot reach the middle.
              return (
                Math.abs(offset) <= CENTER_SLACK ||
                (offset < 0 && element.scrollTop <= 0) ||
                (offset > 0 && element.scrollTop >= room - 1)
              );
            },
            highlight() {
              if (visible() && target.isConnected && element.contains(target))
                target.dispatchEvent(new CustomEvent("vb:message-highlight"));
            },
          }
        : null;
    },
    listen(scroll, growth, older, touched) {
      let active = true;
      // The "Carregando…" line at the top loads older messages when it comes within 150px of view (Gimenes #6078).
      // It is observed again after each change, so a window that does not fill the chat keeps loading by itself.
      // The test DOM has no IntersectionObserver; every supported browser does.
      const near =
        typeof IntersectionObserver === "undefined"
          ? null
          : new IntersectionObserver(
              (entries) => {
                if (
                  active &&
                  element.isConnected &&
                  entries.some((entry) => entry.isIntersecting)
                )
                  older();
              },
              { root: element, rootMargin: "150px 0px 0px 0px" },
            );
      const resized = () => {
        if (active && element.isConnected) growth();
      };
      // A message under the pointer grows because its hover opened the reaction row: following the bottom then
      // moved the whole conversation up under the pointer, and a tall image left the hover and came back in a loop
      // (Gui #5740). The room opens below it instead.
      // ponytail: a message that streams while hovered does not follow the bottom until the pointer leaves it.
      // A row that pops in (Chat.svelte, `data-chat-arrive`) grows for 360ms: the chat follows it to the bottom also
      // under the pointer, or the new message stayed under the fold.
      const resize = new ResizeObserver((entries) => {
        if (
          element.querySelector("[data-chat-arrive]") ||
          !entries.every(
            (entry) =>
              entry.target !== element && entry.target.matches(":hover"),
          )
        )
          resized();
      });
      const observedChildren = new Set<Element>();
      const syncResizeTargets = () => {
        for (const child of observedChildren) {
          if (child.parentElement === element) continue;
          resize.unobserve(child);
          observedChildren.delete(child);
        }
        for (const child of element.children) {
          if (observedChildren.has(child)) continue;
          resize.observe(child);
          observedChildren.add(child);
        }
      };
      const rearmOlder = () => {
        near?.disconnect();
        const line = element.querySelector("[data-chat-older]");
        if (line) near?.observe(line);
      };
      let resizeTargetsDirty = false;
      const mutation = new MutationObserver((records) => {
        if (!active) return;
        resizeTargetsDirty ||= records.some(
          (record) => record.target === element,
        );
        if (!element.isConnected) return;
        // A message's hover toolbar mounts while a wheel moves messages under the pointer, before the scroll
        // event unpins the chat: growth() then pulled the reader back to the bottom.
        if (records.every(hoverOnly)) return;
        if (resizeTargetsDirty) {
          resizeTargetsDirty = false;
          syncResizeTargets();
        }
        rearmOlder();
        growth();
      });
      resize.observe(element);
      syncResizeTargets();
      rearmOlder();
      mutation.observe(element, { childList: true, subtree: true });
      element.addEventListener("scroll", scroll);
      // On the whole page: a person who writes, or opens a menu, is also not moved by messages that come late.
      const use = { capture: true, passive: true };
      for (const name of USES)
        element.ownerDocument.addEventListener(name, touched, use);
      element.ownerDocument.fonts?.addEventListener("loadingdone", resized);
      return () => {
        if (!active) return;
        active = false;
        resize.disconnect();
        near?.disconnect();
        mutation.disconnect();
        element.removeEventListener("scroll", scroll);
        for (const name of USES)
          element.ownerDocument.removeEventListener(name, touched, use);
        element.ownerDocument.fonts?.removeEventListener(
          "loadingdone",
          resized,
        );
      };
    },
  };
}
