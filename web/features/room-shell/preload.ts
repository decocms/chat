import { chunkUrls } from "../deferred-view/warmChunks";

/** The id of the JSON list in index.html that web/build/lazyChunks.ts writes: the files of an open room's code. */
export const ROOM_CHUNKS_ID = "vb-room-chunks";

/** Asks for the room's code without running it, so that it is here when the room asks for it after its first frame
 *  (RoomShell). A file that does not come changes nothing: the room asks again, and says so when that fails too. */
export function preloadRoom(doc: Document) {
  for (const href of chunkUrls(doc, ROOM_CHUNKS_ID))
    doc.head.append(
      Object.assign(doc.createElement("link"), {
        rel: "modulepreload",
        crossOrigin: "",
        href,
      }),
    );
}
