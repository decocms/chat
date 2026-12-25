<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import { documentTarget, type DocumentTarget } from "../documents/model";
  import type { DocumentSession } from "../documents/session";
  import type { CanvasEditor, CanvasEditorState, CanvasTool } from "./editor";
  /**
   * The panel's Canvas tab (chat-ux chat.doc-canvas): the canvas of the doc beside the chat, the room's or the
   * thread's, live over the doc's socket. The board is editor.ts (framework-free, also bundled for the native apps);
   * this component draws its tools and zoom, in the panel's design.
   */
  let {
    owner,
    room,
    thread,
    en,
    phone = false,
  }: {
    owner: DocumentSession;
    room: Room;
    thread: string;
    en: boolean;
    phone?: boolean;
  } = $props();

  // The doc the panel shows (the room's or the thread's): its canvas is in the same live doc.
  let target = $state<DocumentTarget | null>(null);
  $effect(() =>
    owner.state.subscribe((value) => {
      target = value.target;
    }),
  );
  const at = $derived(target ?? documentTarget(room, thread, false));
  const name = $derived(at.roomId + (at.epicId ? `~${at.epicId}` : ""));
  // Strings, so the board reconnects only when the doc changes (the state publishes often).
  const account = $derived(at.account);

  let host: HTMLDivElement | undefined = $state();
  let editor: CanvasEditor | null = null;
  let view = $state<CanvasEditorState>({
    tool: "select",
    zoom: 1,
    selected: 0,
    count: 0,
    canUndo: false,
    canRedo: false,
  });
  let status = $state<"connected" | "connecting" | "disconnected">(
    "connecting",
  );
  let denied = $state(false);

  $effect(() => {
    const el = host,
      room = name,
      by = account,
      who = untrack(() => owner.who());
    if (!el) return;
    let gone = false;
    untrack(() => {
      denied = false;
      status = "connecting";
    });
    void import("./connect").then(({ connectCanvas }) => {
      if (gone) return;
      editor = connectCanvas(el, {
        url: `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/yjs`,
        room,
        by,
        name: who?.name ?? by,
        color: who?.color ?? "#30bced",
        label: "Canvas",
        onState: (s) => (view = s),
        onStatus: (s) => (status = s),
        onDenied: () => (denied = true),
      });
    });
    return () => {
      gone = true;
      editor?.destroy();
      editor = null;
    };
  });
  onDestroy(() => editor?.destroy());

  const tools: { tool: CanvasTool; icon: IconName; pt: string; en: string }[] =
    [
      { tool: "hand", icon: "hand", pt: "Mover o quadro (H)", en: "Pan (H)" },
      {
        tool: "select",
        icon: "cursor-02",
        pt: "Selecionar (V)",
        en: "Select (V)",
      },
      { tool: "rect", icon: "square", pt: "Caixa (R)", en: "Box (R)" },
      { tool: "ellipse", icon: "circle", pt: "Círculo (O)", en: "Circle (O)" },
      {
        tool: "arrow",
        icon: "arrow-up-right",
        pt: "Seta (A)",
        en: "Arrow (A)",
      },
      { tool: "text", icon: "type-01", pt: "Texto (T)", en: "Text (T)" },
    ];
  const say = (pt: string, english: string) => (en ? english : pt);
</script>

<div
  data-canvas-pane
  class="relative h-full min-h-0 overflow-hidden bg-background"
>
  <div bind:this={host} class="absolute inset-0"></div>
  <div
    role="toolbar"
    aria-label={say("Ferramentas do canvas", "Canvas tools")}
    class={phone
      ? "absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-md"
      : "absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-md"}
  >
    {#each tools as item (item.tool)}{#if item.tool === "rect"}<span
          class="mx-0.5 h-5 w-px bg-border"
        ></span>{/if}<IconButton
        label={say(item.pt, item.en)}
        tooltipSide={phone ? "top" : "bottom"}
        size={phone ? "icon" : "icon-sm"}
        variant={view.tool === item.tool ? "default" : "ghost"}
        aria-pressed={view.tool === item.tool}
        data-canvas-tool={item.tool}
        onclick={() => editor?.setTool(item.tool)}
        ><Icon icon={item.icon} size={16} /></IconButton
      >{/each}
  </div>
  <div
    class={phone
      ? "absolute top-3 left-3 flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 text-xs text-muted-foreground"
      : "absolute bottom-3 left-3 flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 text-xs text-muted-foreground"}
  >
    <IconButton
      label={say("Diminuir", "Zoom out")}
      onclick={() => editor?.zoomBy(1 / 1.2)}
      ><Icon icon="minus" size={16} /></IconButton
    ><span class="min-w-10 text-center tabular-nums"
      >{Math.round(view.zoom * 100)}%</span
    ><IconButton
      label={say("Aumentar", "Zoom in")}
      onclick={() => editor?.zoomBy(1.2)}
      ><Icon icon="plus" size={16} /></IconButton
    ><IconButton
      label={say("Ver tudo", "Fit all")}
      onclick={() => editor?.fit()}
      ><Icon icon="expand-01" size={16} /></IconButton
    ><span class="mx-0.5 h-5 w-px bg-border"></span><IconButton
      label={say("Desfazer (⌘Z)", "Undo (⌘Z)")}
      disabled={!view.canUndo}
      onclick={() => editor?.undo()}
      ><Icon icon="reverse-left" size={16} /></IconButton
    ><IconButton
      label={say("Refazer (⌘⇧Z)", "Redo (⌘⇧Z)")}
      disabled={!view.canRedo}
      onclick={() => editor?.redo()}
      ><Icon icon="reverse-right" size={16} /></IconButton
    >{#if view.selected}<IconButton
        label={say("Apagar seleção", "Delete selection")}
        onclick={() => editor?.deleteSelection()}
        ><Icon icon="trash-01" size={16} /></IconButton
      >{/if}
  </div>
  {#if denied || status !== "connected" || !view.count}<div
      class={phone
        ? "pointer-events-none absolute top-3 right-3 max-w-[50%] rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground"
        : "pointer-events-none absolute right-3 bottom-3 max-w-[50%] rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground"}
    >
      {#if denied}{say(
          "Sem acesso ao canvas desta sala.",
          "No access to this room's canvas.",
        )}{:else if status !== "connected"}{say(
          "Conectando…",
          "Connecting…",
        )}{:else}{say(
          "Desenhe com as ferramentas, ou peça ao seu Claude (canvas_draw).",
          "Draw with the tools, or ask your Claude (canvas_draw).",
        )}{/if}
    </div>{/if}
</div>
