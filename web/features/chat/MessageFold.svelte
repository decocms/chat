<script lang="ts" module>
  // The chat can show 300 rows. Share their resize observer, and release its targets as the window moves.
  let observer: ResizeObserver | undefined;
  let observed = 0;
  const measures = new WeakMap<Element, () => void>();
  function observe(
    content: HTMLElement,
    limit: HTMLElement,
    measure: () => void,
  ) {
    observer ??= new ResizeObserver((entries) => {
      // Both the content and the limit can resize in the same batch.
      const changed = new Set(
        entries.map(({ target }) => measures.get(target)),
      );
      for (const update of changed) update?.();
    });
    for (const node of [content, limit]) {
      measures.set(node, measure);
      observer.observe(node);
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

  const INTERACTIVE =
    "a, button, input, select, textarea, label, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable], [role=button], [role=link]";
</script>

<script lang="ts">
  import { tick, type Snippet } from "svelte";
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
  let animation: Animation | undefined;
  const foldable = $derived(enabled && long);
  const clipped = $derived(foldable && !expanded);
  const blocked = new Set<Element>();
  let syncControls: (() => void) | undefined;

  $effect(() => {
    if (!enabled || !content || !limit) return;
    const body = content;
    const cap = limit;
    return observe(body, cap, () => {
      long = body.offsetHeight > cap.offsetHeight;
      syncControls?.();
    });
  });

  function restoreControls() {
    for (const node of blocked) node.removeAttribute("inert");
    blocked.clear();
  }

  $effect(() => {
    if (!foldable || (expanded && !moving) || !content || !limit) return;
    const body = content;
    const cap = limit;
    const sync = () => {
      const end = body.getBoundingClientRect().top + cap.offsetHeight;
      const hidden = new Set(
        [...body.querySelectorAll(INTERACTIVE)].filter((control) =>
          [...control.getClientRects()].some((rect) => rect.bottom > end),
        ),
      );
      for (const node of blocked) {
        if (hidden.has(node)) continue;
        node.removeAttribute("inert");
        blocked.delete(node);
      }
      const focused = body.ownerDocument.activeElement;
      for (const node of hidden) {
        if (node.closest("[inert]")) continue;
        if (node.contains(focused)) button?.focus({ preventScroll: true });
        node.setAttribute("inert", "");
        blocked.add(node);
      }
    };
    sync();
    syncControls = sync;
    // Cards can replace their controls without changing their height.
    const changes = new MutationObserver(sync);
    changes.observe(body, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      syncControls = undefined;
      restoreControls();
    };
  });

  function toggle() {
    if (!foldable || selecting || !viewport || !content || !limit) return;
    const from = viewport.getBoundingClientRect().height;
    const to = expanded ? limit.offsetHeight : content.offsetHeight;
    animation?.cancel();
    animation = undefined;
    expanded = !expanded;
    const reduce = viewport.ownerDocument.defaultView?.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    moving = !reduce && from !== to && typeof viewport.animate === "function";
    if (!moving) return;
    const current = viewport.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      {
        duration: 320,
        easing: "cubic-bezier(.22,.78,.23,1)",
        fill: "forwards",
      },
    );
    animation = current;
    current.onfinish = async () => {
      if (animation !== current) return;
      moving = false;
      await tick();
      if (animation !== current) return;
      animation = undefined;
      current.cancel();
    };
  }

  $effect(() => {
    if (!foldable) {
      animation?.cancel();
      animation = undefined;
      moving = false;
    }
  });

  $effect(() => {
    if (!article || !foldable || selecting) return;
    const row = article;
    const click = (event: MouseEvent) => {
      const target = event.target;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.detail > 1 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(target instanceof Element) ||
        !target.closest(
          "[data-message-head], [data-message-avatar], [data-message-fold]",
        ) ||
        target.closest(INTERACTIVE) ||
        row.ownerDocument.getSelection()?.isCollapsed === false
      )
        return;
      toggle();
    };
    row.addEventListener("click", click);
    return () => row.removeEventListener("click", click);
  });

  // A search hit or a reply link must show the content it pointed to. The viewport already re-centers the jump.
  $effect(() => {
    if (!article || !enabled) return;
    const row = article;
    const reveal = () => {
      animation?.cancel();
      animation = undefined;
      moving = false;
      expanded = true;
    };
    row.addEventListener("vb:message-highlight", reveal);
    return () => row.removeEventListener("vb:message-highlight", reveal);
  });
  $effect(() => () => animation?.cancel());
</script>

<div
  {id}
  data-message-fold
  data-message-collapsed={clipped || undefined}
  bind:this={viewport}
  class={[
    enabled && "relative",
    (clipped || moving) && "overflow-clip",
    clipped && !moving && "max-h-47",
    clipped &&
      "mask-[linear-gradient(to_bottom,#000_calc(100%-3.5rem),transparent)]",
  ]}
>
  {#if enabled}<span
      data-message-fold-limit
      bind:this={limit}
      aria-hidden="true"
      class="pointer-events-none invisible absolute top-0 h-47 w-0"
    ></span>{/if}
  <div
    bind:this={content}
    data-message-fold-content
    class="flow-root space-y-1"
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
    onclick={toggle}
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
