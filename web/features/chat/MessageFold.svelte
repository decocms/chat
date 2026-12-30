<script lang="ts" module>
  // The chat can show 300 rows. Share their resize observer, and release its targets as the window moves.
  let observer: ResizeObserver | undefined;
  let observed = 0;
  const measures = new WeakMap<Element, (entry: ResizeObserverEntry) => void>();
  function observe(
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

  const FOLD_MS = 320;
  const INTERACTIVE =
    "a, button, input, select, textarea, label, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable], [role=button], [role=link]";
</script>

<script lang="ts">
  import { flushSync, tick, type Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../app/chatTypes";

  let {
    children,
    article,
    enabled,
    selecting,
    t,
  }: {
    children: Snippet;
    article: HTMLElement | undefined;
    enabled: boolean;
    selecting: boolean;
    t: ChatBridge["t"];
  } = $props();

  const id = $props.id();
  let viewport = $state<HTMLElement>();
  let content = $state<HTMLElement>();
  let limit = $state<HTMLElement>();
  let button = $state<HTMLButtonElement>();
  let long = $state(false);
  let expanded = $state(false);
  let moving = $state(false);
  let motionGuard: ReturnType<typeof setTimeout> | undefined;
  let focusRevealed = false;
  const foldable = $derived(enabled && long);
  const capped = $derived(enabled && !expanded);
  const restrict = $derived(foldable && (capped || moving));

  $effect(() => {
    if (!enabled || !content || !limit) return;
    return observe(content, limit, (overflows) => {
      long = overflows;
    });
  });

  $effect(() => {
    if (!restrict || !content || !viewport) return;
    const body = content;
    const root = viewport;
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
      const controls = new Set(body.querySelectorAll(INTERACTIVE));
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
                if (node.contains(body.ownerDocument.activeElement))
                  button?.focus({ preventScroll: true });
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
  });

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
    if (!foldable || selecting) return;
    stopMotion();
    expanded = !expanded;
    focusRevealed = expanded && keyboard;
    const view = viewport?.ownerDocument.defaultView;
    moving =
      !!view?.CSS?.supports("block-size", "calc-size(auto, min(size, 1px))") &&
      !view.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (moving) {
      // When a reflow or motion preference cancels the transition there is no transitionend event.
      motionGuard = setTimeout(finishMotion, FOLD_MS + 50);
    } else void finishMotion();
  }

  function endTransition(event: TransitionEvent) {
    if (
      moving &&
      event.target === viewport &&
      (event.propertyName === "block-size" || event.propertyName === "height")
    )
      void finishMotion();
  }

  $effect(() => {
    if (!foldable) {
      focusRevealed = false;
      stopMotion();
    }
  });

  $effect(() => {
    if (!article || !foldable || selecting) return;
    const row = article;
    const click = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest(INTERACTIVE);
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.detail > 1 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !target.closest(
          "[data-message-head], [data-message-avatar], [data-message-fold]",
        ) ||
        (control && control !== content) ||
        row.ownerDocument.getSelection()?.isCollapsed === false
      )
        return;
      toggle();
    };
    row.addEventListener("click", click);
    return () => row.removeEventListener("click", click);
  });

  // Open before the chat measures a search hit or a reply link for its first scroll.
  $effect(() => {
    if (!article || !enabled) return;
    const row = article;
    const reveal = () => {
      if (expanded && !moving) return;
      flushSync(() => {
        focusRevealed = false;
        stopMotion();
        expanded = true;
      });
    };
    row.addEventListener("vb:message-unfold", reveal);
    return () => row.removeEventListener("vb:message-unfold", reveal);
  });
  $effect(() => () => clearTimeout(motionGuard));
</script>

<div
  {id}
  data-message-fold
  data-message-collapsed={(foldable && capped) || undefined}
  bind:this={viewport}
  ontransitionend={endTransition}
  class={[
    // The clip below sat flush with the message, so it cut the edge (a 1px box-shadow) and the focus ring (outline
    // 2px, offset 2px) of a button at the body's side, top or foot: an agent's choices, a permission's Aprovar
    // (Gimenes, df22340d msg 3618). The viewport reaches 4px out (-m-1) and the content pads it back (p-1): the text
    // stays where it was, and the clip has room for the ring. The cap counts the 8px (107 = 105 + 2).
    "-m-1",
    enabled && "relative",
    (capped || moving) && "overflow-clip",
    capped &&
      "max-h-107 supports-[block-size:calc-size(auto,min(size,1px))]:max-h-none supports-[block-size:calc-size(auto,min(size,1px))]:[block-size:calc-size(auto,min(size,calc(var(--spacing)*107)))]",
    enabled &&
      expanded &&
      "supports-[block-size:calc-size(auto,min(size,1px))]:[block-size:calc-size(auto,size)]",
    moving &&
      "transition-[block-size] duration-320 ease-[cubic-bezier(.22,.78,.23,1)] motion-reduce:transition-none",
    foldable &&
      capped &&
      "mask-[linear-gradient(to_bottom,#000_calc(100%-3.5rem),transparent)]",
  ]}
>
  {#if enabled}<span
      data-message-fold-limit
      bind:this={limit}
      aria-hidden="true"
      class="pointer-events-none invisible absolute top-0 h-107 w-0"
    ></span>{/if}
  <div
    bind:this={content}
    data-message-fold-content
    tabindex={foldable && expanded ? -1 : undefined}
    class="flow-root space-y-1 p-1 focus-visible:outline-2 focus-visible:outline-ring"
  >
    {@render children()}
  </div>
</div>
{#if foldable}
  <button
    type="button"
    data-message-fold-toggle
    bind:this={button}
    aria-controls={id}
    aria-expanded={expanded}
    aria-label={expanded ? t("Recolher mensagem") : t("Expandir mensagem")}
    class="flex min-h-7 w-full cursor-pointer items-center gap-2 rounded-control border-0 bg-transparent p-0 text-muted-foreground outline-none before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-10"
    onclick={(event) => toggle(event.detail === 0)}
    ><Icon
      icon="chevron-down"
      size={14}
      class={[
        "shrink-0 transition-transform duration-240 motion-reduce:transition-none",
        expanded && "rotate-180",
      ]
        .filter(Boolean)
        .join(" ")}
    /></button
  >
{/if}
