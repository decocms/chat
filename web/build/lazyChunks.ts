import type { Plugin } from "vite";
import { ROOM_CHUNKS_ID } from "../features/room-shell/preload";
import { LAZY_CHUNKS_ID } from "../features/deferred-view/warmChunks";

type BundleItem =
  | {
      type: "chunk";
      fileName: string;
      /** The module that an import() of this chunk gives. */
      facadeModuleId?: string | null;
      imports: readonly string[];
      dynamicImports: readonly string[];
    }
  | { type: "asset"; fileName: string };

/** What web/main.ts loads early on some pages only: a tab that began on another page still needs these files later. */
const SOME_PAGES =
  /\/web\/features\/(room-shell\/RoomScene|home\/HomePanel|application\/HomeInbox)\.svelte$/;

const ROOM = /\/web\/features\/room-shell\/RoomScene\.svelte$/;

/** The JS chunks that the page does not load at start. At start it loads the entry, its static imports, and one of the
 *  entry's own dynamic imports (web/main.ts: the app or the auth page) with its static imports. Sorted, so the same
 *  build gives the same HTML. */
export function lazyChunkFiles(
  bundle: Record<string, BundleItem>,
  entry: string,
): string[] {
  const start = new Set<string>();
  const visit = (file: string) => {
    const item = bundle[file];
    if (start.has(file) || item?.type !== "chunk") return;
    start.add(file);
    for (const next of item.imports) visit(next);
  };
  visit(entry);
  const first = bundle[entry];
  if (first?.type === "chunk")
    for (const next of first.dynamicImports) {
      const item = bundle[next];
      if (item?.type === "chunk" && SOME_PAGES.test(item.facadeModuleId ?? ""))
        continue;
      visit(next);
    }
  return Object.values(bundle)
    .filter(
      (item) =>
        item.type === "chunk" &&
        item.fileName.endsWith(".js") &&
        !start.has(item.fileName),
    )
    .map((item) => item.fileName)
    .sort();
}

/** The files that the room's code adds to those of the start: web/main.ts asks for them early (room-shell/preload.ts). */
export function roomChunkFiles(
  bundle: Record<string, BundleItem>,
  entry: string,
): string[] {
  const lazy = new Set(lazyChunkFiles(bundle, entry)),
    files = new Set<string>();
  const visit = (file: string) => {
    const item = bundle[file];
    if (files.has(file) || !lazy.has(file) || item?.type !== "chunk") return;
    files.add(file);
    for (const next of item.imports) visit(next);
  };
  for (const [file, item] of Object.entries(bundle))
    if (item.type === "chunk" && ROOM.test(item.facadeModuleId ?? ""))
      visit(file);
  return [...files].sort();
}

/** Writes the lazy chunks of the build into index.html as JSON (not a script that runs). The app fetches them into the
 *  HTTP cache soon after it starts, so a later deploy does not remove a chunk that this tab still needs. */
export function lazyChunkList(): Plugin {
  let base = "/";
  return {
    name: "deco-chat-lazy-chunks",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.bundle || !ctx.chunk) return html;
        const bundle = ctx.bundle as Record<string, BundleItem>,
          entry = ctx.chunk.fileName;
        const list = (id: string, files: string[]) => ({
          tag: "script",
          attrs: { type: "application/json", id },
          children: JSON.stringify(files.map((file) => base + file)).replaceAll(
            "<",
            "\\u003c",
          ),
          injectTo: "head" as const,
        });
        return {
          html,
          tags: [
            list(LAZY_CHUNKS_ID, lazyChunkFiles(bundle, entry)),
            list(ROOM_CHUNKS_ID, roomChunkFiles(bundle, entry)),
          ],
        };
      },
    },
  };
}
