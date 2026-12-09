import type { RoomCommand } from "../../../shared/commands";
import { TYPING_QUIET_MS, TYPING_TTL_MS } from "../root-room/typers";

export type TypingCommand = Extract<
  RoomCommand,
  { t: "typing.start" | "typing.end" }
>;

/** While you type, typing.start goes again at most this often: before the others' TYPING_TTL_MS ends. */
export const TYPING_REFRESH_MS = 3000;

/** The composer's typing.start / typing.end for one thread. `edit` on each change of the text, `stop` on a send, a
 *  blur or when the composer leaves. An empty text is a stop. A start within TYPING_QUIET_MS of a typing.end waits
 *  for that time to end, because the others drop it before then (root-room/typers.ts). */
export function createTypingSender(
  thread: string,
  send: (command: TypingCommand) => void,
  now: () => number = Date.now,
  schedule: (fn: () => void, ms: number) => unknown = setTimeout,
  cancel: (timer: unknown) => void = (timer) =>
    clearTimeout(timer as ReturnType<typeof setTimeout>),
) {
  let last = 0,
    ended = 0,
    waiting: unknown;
  function start() {
    waiting = undefined;
    last = now();
    send({ t: "typing.start", thread });
  }
  function stop() {
    if (waiting !== undefined) cancel(waiting);
    waiting = undefined;
    // Nothing went in the last TYPING_TTL_MS: the others forgot it already.
    const live = last > 0 && now() - last < TYPING_TTL_MS;
    last = 0;
    if (!live) return;
    ended = now();
    send({ t: "typing.end", thread });
  }
  return {
    edit(text: string) {
      if (!text.trim()) return stop();
      const at = now();
      if (waiting !== undefined || (last && at - last < TYPING_REFRESH_MS))
        return;
      const wait = ended ? ended + TYPING_QUIET_MS - at : 0;
      if (wait > 0) waiting = schedule(start, wait);
      else start();
    },
    stop,
  };
}

/** "Ana está digitando…": one or two names, else a count-free line. */
export function typingLine(
  names: readonly string[],
  t: (text: string, vars?: Record<string, string | number>) => string,
): string {
  const [a, b] = names;
  if (!a) return "";
  if (!b) return t("{name} está digitando…", { name: a });
  if (names.length === 2) return t("{a} e {b} estão digitando…", { a, b });
  return t("Várias pessoas estão digitando…");
}
