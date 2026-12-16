<script lang="ts">
  import { onMount } from "svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { flowText, type FlowCopyKey } from "./copy";
  import FlowScreen from "./FlowScreen.svelte";
  import {
    ARROWS,
    BANDS,
    FRAMES,
    FRAME_H,
    FRAME_W,
    SCREEN_H,
    SCREEN_W,
    arrowGeometry,
    boardBox,
    fitView,
    panBy,
    viewTransform,
    zoomAt,
    type View,
  } from "./model";

  /** The onboarding flow as a Figma-like board: drag to pan, wheel or pinch to zoom. A design preview. */
  let { lang }: { lang: ApplicationLanguage } = $props();
  const say = (key: FlowCopyKey) => flowText(lang, key);
  const board = boardBox();
  let surface: SVGSVGElement | undefined = $state();
  let view: View = $state({ x: 0, y: 0, scale: 0.2 });
  let drag: { id: number; x: number; y: number } | null = null;
  let dragging = $state(false);

  const screen = () => ({
    width: surface?.clientWidth ?? window.innerWidth,
    height: surface?.clientHeight ?? window.innerHeight,
  });
  const fit = () => (view = fitView(board, screen()));
  const zoomCenter = (factor: number) => {
    const { width, height } = screen();
    view = zoomAt(view, { x: width / 2, y: height / 2 }, factor);
  };
  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const box = surface?.getBoundingClientRect();
      view = zoomAt(
        view,
        {
          x: event.clientX - (box?.left ?? 0),
          y: event.clientY - (box?.top ?? 0),
        },
        Math.exp(-event.deltaY * 0.01),
      );
    } else view = panBy(view, -event.deltaX, -event.deltaY);
  }
  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragging = true;
    surface?.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    view = panBy(view, event.clientX - drag.x, event.clientY - drag.y);
    drag = { ...drag, x: event.clientX, y: event.clientY };
  }
  function up(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    dragging = false;
  }
  onMount(() => {
    fit();
    // A wheel listener that may cancel the page's own zoom and scroll.
    const node = surface;
    node?.addEventListener("wheel", wheel, { passive: false });
    return () => node?.removeEventListener("wheel", wheel);
  });
</script>

<svelte:head><title>{say("title")} · deco.chat</title></svelte:head>

<div
  class="fixed inset-0 overflow-hidden bg-muted text-foreground select-none"
  data-onboarding-flow
>
  <svg
    bind:this={surface}
    class={[
      "size-full touch-none",
      dragging ? "cursor-grabbing" : "cursor-grab",
    ]}
    role="application"
    aria-label={say("title")}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  >
    <defs>
      <marker
        id="flow-head"
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="8"
        markerHeight="8"
        orient="auto-start-reverse"
      >
        <path d="M 0 0 L 10 5 L 0 10 z" class="fill-muted-foreground" />
      </marker>
    </defs>
    <g transform={viewTransform(view)}>
      {#each BANDS as band (band.lane)}
        <rect
          x={band.x}
          y={band.y}
          width={band.width}
          height={band.height}
          rx="32"
          class="fill-background/60 stroke-border"
          stroke-width="2"
        />
        <text
          x={band.x + band.width - 40}
          text-anchor="end"
          y={band.lane === "desktop" ? band.y + band.height - 64 : band.y + 60}
          class="fill-foreground text-4xl font-semibold">{say(band.title)}</text
        >
        <text
          x={band.x + band.width - 40}
          text-anchor="end"
          y={band.lane === "desktop" ? band.y + band.height - 30 : band.y + 94}
          class="fill-muted-foreground text-xl">{say(band.note)}</text
        >
      {/each}
      {#each ARROWS as arrow (`${arrow.from}-${arrow.to}`)}
        {@const geometry = arrowGeometry(arrow)}
        <path
          d={geometry.path}
          class="fill-none stroke-muted-foreground"
          stroke-width="3"
          marker-end="url(#flow-head)"
        />
        <foreignObject
          x={geometry.mid.x - 170}
          y={geometry.mid.y - 20}
          width="340"
          height="40"
        >
          <div class="flex size-full items-center justify-center">
            <span
              class="rounded-full bg-card px-3 py-1 text-base font-medium whitespace-nowrap text-foreground shadow-edge"
              >{say(arrow.label)}</span
            >
          </div>
        </foreignObject>
      {/each}
      {#each FRAMES as frame (frame.id)}
        <foreignObject x={frame.x} y={frame.y - 76} width={FRAME_W} height="34">
          <div class="flex h-full items-center">
            <span
              class={[
                "rounded-full px-3 py-1 text-base font-semibold",
                frame.image
                  ? "bg-card text-foreground shadow-edge"
                  : "bg-warning text-warning-foreground",
              ]}>{say(frame.image ? "real" : "proposal")}</span
            >
          </div>
        </foreignObject>
        <text
          x={frame.x}
          y={frame.y - 14}
          class="fill-muted-foreground text-lg font-medium"
          >{say(frame.label)}</text
        >
        {#if frame.image}
          <clipPath id={`flow-clip-${frame.id}`}>
            <rect
              x={frame.x}
              y={frame.y}
              width={FRAME_W}
              height={FRAME_H}
              rx="12"
            />
          </clipPath>
          <image
            href={frame.image}
            x={frame.x}
            y={frame.y}
            width={FRAME_W}
            height={FRAME_H}
            clip-path={`url(#flow-clip-${frame.id})`}
            class="pointer-events-none"
          />
        {:else}
          <g
            transform={`translate(${frame.x} ${frame.y}) scale(${FRAME_W / SCREEN_W})`}
          >
            <foreignObject width={SCREEN_W} height={SCREEN_H}>
              <FlowScreen id={frame.id} {lang} />
            </foreignObject>
          </g>
        {/if}
        <rect
          x={frame.x}
          y={frame.y}
          width={FRAME_W}
          height={FRAME_H}
          rx="12"
          class="fill-none stroke-border"
          stroke-width="2"
        />
      {/each}
    </g>
  </svg>
  <div
    class="pointer-events-none fixed inset-x-3 top-3 flex items-start justify-between gap-3"
  >
    <div
      class="pointer-events-auto flex flex-col gap-0.5 rounded-xl bg-card px-4 py-2.5 shadow-edge"
    >
      <h1 class="m-0 text-sm font-semibold">{say("title")}</h1>
      <p class="m-0 text-xs text-muted-foreground">{say("hint")}</p>
    </div>
    <div
      class="pointer-events-auto flex items-center gap-1 rounded-xl bg-card p-1 shadow-edge"
    >
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={say("zoomOut")}
        onclick={() => zoomCenter(1 / 1.25)}
        ><Icon icon="minus" size={16} /></Button
      >
      <span class="w-12 text-center text-xs text-muted-foreground tabular-nums"
        >{Math.round(view.scale * 100)}%</span
      >
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={say("zoomIn")}
        onclick={() => zoomCenter(1.25)}><Icon icon="plus" size={16} /></Button
      >
      <Button size="sm" variant="ghost" onclick={fit}
        ><Icon icon="expand-01" size={14} />{say("fit")}</Button
      >
    </div>
  </div>
</div>
