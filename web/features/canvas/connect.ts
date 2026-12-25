// A doc's canvas over the doc's live socket (/yjs/<room>[~<epic>], y-websocket, the same DocRoom as the doc's text):
// the web panel (CanvasPane.svelte) and the native bundle (bundle.ts) both open it here.
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import {
  mountCanvasEditor,
  type CanvasEditor,
  type CanvasEditorState,
} from "./editor";

export type CanvasConnectOptions = {
  /** ws(s)://<host>/yjs */
  url: string;
  /** "<room>" or "<room>~<epic>" */
  room: string;
  by: string;
  name: string;
  color: string;
  label?: string;
  /** The native apps pass their own socket (the page cannot put a Bearer on a WebSocket), as doc-editor.js does. */
  WebSocketPolyfill?: typeof WebSocket;
  onState?(state: CanvasEditorState): void;
  onStatus?(status: "connected" | "connecting" | "disconnected"): void;
  onDenied?(): void;
};

export function connectCanvas(
  host: HTMLElement,
  options: CanvasConnectOptions,
): CanvasEditor {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(options.url, options.room, doc, {
    connect: false,
    disableBc: true,
    ...(options.WebSocketPolyfill
      ? { WebSocketPolyfill: options.WebSocketPolyfill }
      : {}),
    shouldReconnect: (event) =>
      event.code !== 4003 && !(event.code >= 4400 && event.code < 4500),
  });
  const status = ({
    status,
  }: {
    status: "connected" | "connecting" | "disconnected";
  }) => options.onStatus?.(status);
  const closed = (event: { code: number }) => {
    if ([4003, 4401, 4403].includes(event.code)) options.onDenied?.();
  };
  provider.on("status", status);
  provider.on("closed", closed);
  const editor = mountCanvasEditor(host, {
    doc,
    awareness: provider.awareness,
    by: options.by,
    name: options.name,
    color: options.color,
    label: options.label,
    onState: options.onState,
  });
  provider.connect();
  return {
    ...editor,
    destroy() {
      editor.destroy();
      provider.off("status", status);
      provider.off("closed", closed);
      provider.destroy();
      doc.destroy();
    },
  };
}
