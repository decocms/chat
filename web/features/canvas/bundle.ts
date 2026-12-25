// canvas-editor.js for the iOS and Android WebViews (bun run build:canvas-editor), like their doc-editor.js: the same
// editor as the web panel. The app draws the tools and calls window.decoCanvas; colors follow the --vb-* custom
// properties the page sets (light values when it sets none). The socket is the app's (WebSocketPolyfill).
import { connectCanvas, type CanvasConnectOptions } from "./connect";
import type { CanvasEditor } from "./editor";

let current: CanvasEditor | null = null;
const api = {
  /** Opens the canvas in `#canvas` (or `host`): { url, room, by, name, color, WebSocketPolyfill?, onState? }. */
  mount(options: CanvasConnectOptions & { host?: HTMLElement }) {
    current?.destroy();
    const host = options.host ?? document.getElementById("canvas");
    if (!host) throw new Error("no #canvas element");
    current = connectCanvas(host, options);
    return current;
  },
  destroy() {
    current?.destroy();
    current = null;
  },
};
Object.assign(window, { decoCanvas: api });
