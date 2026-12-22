// What the page and the script know about a mode.
import type { Message } from "../../../shared/room";
import type { Key, View } from "../core/types";
export type Screen = Pick<
  View<Message>,
  "key" | "status" | "messages" | "more" | "partial"
>;
export type Client = {
  open(key: Key): void;
  older(): void;
  /** The tab woke up. */
  resume(): void;
  /** What changed meanwhile. The app has a socket for this; the read grant does not. The two modes ask the same way. */
  poll(): void;
  /** No request and no write is on its way. */
  idle(): boolean;
  /** The server confirmed the rooms since the page opened (or it said why not). */
  ready(): boolean;
  close(): void;
};
export type Ask = (
  path: string,
  body: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;
export type Draw = (screen: Screen) => void;
/** Messages in a window, in both modes. */
export const WINDOW = 60;
export const sizeOf = (messages: readonly Message[]) =>
  messages.reduce((n, m) => n + JSON.stringify(m).length, 0);
