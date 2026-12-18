import type { Readable } from "svelte/store";
import type { Room } from "../../../shared/room";

export const UPLOAD_MESSAGE_WAIT_MS = 5000;
type UploadMessage = { id: number; thread: string };
/** The upload's message is in the room: the one fileAdd named (Room.fileMsgs), any message that carries the file,
 *  or, with no name, any message as new as the file (its message was posted after it was stored). */
function arrived(room: Room, file: { id: string; ts: number }) {
  const msg = room.fileMsgs?.[file.id];
  return room.messages.some(
    (m) =>
      m.id === msg?.id ||
      m.files?.some((f) => f.id === file.id) ||
      (!msg && m.ts >= file.ts),
  );
}
/** Resolves when the message an upload of `file` was posted with is in the tab's room, at once when it is there. A
 *  room app waits for it before it reads the room, so its first deco_chat_read has that message: the file can come
 *  first (fileAdd as a live event, or a files read when an agent opens the app), the message by a fetch that may
 *  end later. After `ms` it asks for the message when fileAdd named it (`fetch`) and resolves when that ends or
 *  after `ms` more: a lost fetch never holds the app. */
export function uploadMessage(
  state: Readable<{ room: Room | null }>,
  file: { id: string; ts: number },
  fetch: (msg: UploadMessage) => Promise<unknown>,
  ms = UPLOAD_MESSAGE_WAIT_MS,
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false,
      waiting: UploadMessage | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      stop = () => {};
    const done = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      stop();
      resolve();
    };
    stop = state.subscribe(({ room }) => {
      if (!room || arrived(room, file)) done();
      else waiting = room.fileMsgs?.[file.id];
    });
    if (settled) return stop();
    timer = setTimeout(() => {
      if (!waiting) return done();
      timer = setTimeout(done, ms);
      void fetch(waiting).then(done, done);
    }, ms);
  });
}
