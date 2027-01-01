import { flushSync, tick } from "svelte";
import { holdClippedControls } from "./clippedControls";
import { observeOverflow } from "./overflow";
import { foldsMessage, INTERACTIVE } from "./press";

const FOLD_MS = 320;
/** The browser can animate to the content's own height, and the person did not ask for less motion. */
const animates = (view: (Window & typeof globalThis) | null | undefined) =>
  !!view?.CSS?.supports("block-size", "calc-size(auto, min(size, 1px))") &&
  !view.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A long message, folded at a limit: its size, its open state and its motion. */
export function createFold(
  props: () => {
    article: HTMLElement | undefined;
    enabled: boolean;
    selecting: boolean;
  },
) {
  let viewport = $state.raw<HTMLElement>(),
    content = $state.raw<HTMLElement>(),
    limit = $state.raw<HTMLElement>(),
    long = $state(false),
    expanded = $state(false),
    moving = $state(false);
  let button: HTMLElement | undefined,
    motionGuard: ReturnType<typeof setTimeout> | undefined,
    focusRevealed = false;
  const enabled = $derived(props().enabled);
  const foldable = () => enabled && long;
  const capped = () => enabled && !expanded;
  const restrict = $derived(foldable() && (capped() || moving));

  function stopMotion() {
    clearTimeout(motionGuard);
    moving = false;
  }
  async function finishMotion() {
    stopMotion();
    if (!focusRevealed) return;
    focusRevealed = false;
    await tick();
    // Start the next Tab inside the open content. Keep focus where the reader moved it during the transition.
    if (
      expanded &&
      !moving &&
      button &&
      button === button.ownerDocument.activeElement
    )
      content?.focus();
  }
  function toggle(keyboard = false) {
    if (!foldable() || props().selecting) return;
    stopMotion();
    expanded = !expanded;
    focusRevealed = expanded && keyboard;
    moving = animates(viewport?.ownerDocument.defaultView);
    // When a reflow or motion preference cancels the transition there is no transitionend event.
    if (moving) motionGuard = setTimeout(finishMotion, FOLD_MS + 50);
    else void finishMotion();
  }
  function reveal() {
    if (expanded && !moving) return;
    flushSync(() => {
      focusRevealed = false;
      stopMotion();
      expanded = true;
    });
  }

  $effect(() => {
    if (!enabled || !content || !limit) return;
    return observeOverflow(content, limit, (overflows) => {
      long = overflows;
    });
  });
  $effect(() => {
    if (!restrict || !content || !viewport) return;
    return holdClippedControls(content, viewport, INTERACTIVE, () =>
      button?.focus({ preventScroll: true }),
    );
  });
  $effect(() => {
    if (foldable()) return;
    focusRevealed = false;
    stopMotion();
  });
  $effect(() => {
    const { article: row, selecting } = props();
    if (!row || !foldable() || selecting) return;
    const click = (event: MouseEvent) => {
      if (foldsMessage(event, row, content)) toggle();
    };
    row.addEventListener("click", click);
    return () => row.removeEventListener("click", click);
  });
  // Open before the chat measures a search hit or a reply link for its first scroll.
  $effect(() => {
    const row = props().article;
    if (!row || !enabled) return;
    row.addEventListener("vb:message-unfold", reveal);
    return () => row.removeEventListener("vb:message-unfold", reveal);
  });
  $effect(() => () => clearTimeout(motionGuard));

  return {
    /** Longer than the limit: it can fold. */
    get foldable() {
      return foldable();
    },
    /** The limit holds it now. */
    get capped() {
      return capped();
    },
    get expanded() {
      return expanded;
    },
    get moving() {
      return moving;
    },
    toggle,
    transitionEnd(event: TransitionEvent) {
      if (
        moving &&
        event.target === viewport &&
        (event.propertyName === "block-size" || event.propertyName === "height")
      )
        void finishMotion();
    },
    viewport(node: HTMLElement) {
      viewport = node;
      return () => {
        viewport = undefined;
      };
    },
    content(node: HTMLElement) {
      content = node;
      return () => {
        content = undefined;
      };
    },
    limit(node: HTMLElement) {
      limit = node;
      return () => {
        limit = undefined;
      };
    },
    button(node: HTMLElement) {
      button = node;
      return () => {
        button = undefined;
      };
    },
  };
}
