import { watch, type Reading } from "../../lib/cell.svelte";
import type { Room } from "../../../shared/room";

const UPLOAD_MESSAGE_WAIT_MS = 5000;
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
 *  end later. After `ms` it asks for the message when fileAdd named it (`ask`) and resolves when that ends or
 *  after `ms` more: a lost fetch never holds the app. */
export function uploadMessage(
  state: Reading<{ room: Room | null }>,
  file: { id: string; ts: number },
  ask: (msg: UploadMessage) => Promise<unknown>,
  ms = UPLOAD_MESSAGE_WAIT_MS,
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false,
      timer: ReturnType<typeof setTimeout> | undefined,
      stop = () => {};
    const done = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      stop();
      resolve();
    };
    /** The room is gone, or it has the message: there is nothing to wait for. */
    const ready = ({ room }: { room: Room | null }) =>
      !room || arrived(room, file);
    if (ready(state.peek())) return done();
    // The latest state is enough: a message that arrived stays in the room.
    stop = watch(
      () => state.current,
      (value) => {
        if (ready(value)) done();
      },
    );
    timer = setTimeout(() => {
      const waiting = state.peek().room?.fileMsgs?.[file.id];
      if (!waiting) return done();
      timer = setTimeout(done, ms);
      void ask(waiting).then(done, done);
    }, ms);
  });
}
