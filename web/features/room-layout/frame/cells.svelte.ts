import { untrack } from "svelte";
import type {
  RoomLayoutCells,
  RoomLayoutController,
  RoomLayoutProps,
} from "../types";

type Cell = HTMLElement | null;
/** The nodes that the layout's geometry reads. It starts once all of them are drawn. */
export class FrameCells {
  root = $state.raw<Cell>(null);
  viewport = $state.raw<Cell>(null);
  header = $state.raw<Cell>(null);
  peek = $state.raw<Cell>(null);
  attention = $state.raw<Cell>(null);
  chat = $state.raw<Cell>(null);
  composer = $state.raw<Cell>(null);
  documentToolbar = $state.raw<Cell>(null);
  document = $state.raw<Cell>(null);
  documentContent = $state.raw<Cell>(null);
  /** Starts the layout on the cells, and gives them to who asked for them. */
  start(owner: RoomLayoutController, props: RoomLayoutProps) {
    const cells = this.#drawn();
    if (!cells) return;
    const stop = owner.mount(cells),
      stopChat = untrack(() => props.onChatSurface?.(cells.chat)),
      stopCells = untrack(() => props.onCells?.(cells));
    return () => {
      stop();
      if (typeof stopChat === "function") stopChat();
      if (typeof stopCells === "function") stopCells();
    };
  }
  #drawn(): RoomLayoutCells | null {
    const { root, viewport, header, peek, attention } = this,
      { chat, composer, documentToolbar, document, documentContent } = this;
    if (!root || !viewport || !header || !peek || !attention) return null;
    if (!chat || !composer || !documentToolbar) return null;
    if (!document || !documentContent) return null;
    return {
      root,
      viewport,
      header,
      peek,
      attention,
      chat,
      composer,
      documentToolbar,
      document,
      documentContent,
    };
  }
}
