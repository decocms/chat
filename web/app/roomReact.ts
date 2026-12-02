import type { RoomCommand } from "../../shared/commands";
import { createContentRpcClient } from "../../shared/contentRpc";
import { receiveRoomMessage, sendRoomCommand } from "./transport";

type Socket = Pick<
  WebSocket,
  "readyState" | "send" | "close" | "onopen" | "onmessage" | "onclose"
>;

/**
 * Send one command to a room you don't have open over its socket: open it, send the command as a request, wait for
 * the answer, close. Resolves true when the room accepted it; false when it refused, the socket dropped or
 * `timeoutMs` passed. Only the fallback of `sendRoomCommandOnceHttp` (the room socket /ws/:id is deprecated).
 */
export function sendRoomCommandOnce(
  url: string,
  command: RoomCommand,
  options: { createSocket?: (url: string) => Socket; timeoutMs?: number } = {},
): Promise<boolean> {
  const createSocket =
    options.createSocket ?? ((address: string) => new WebSocket(address));
  const id = `once-${Math.random().toString(36).slice(2, 10)}`;
  return new Promise<boolean>((resolve) => {
    let done = false;
    const socket = createSocket(url);
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), options.timeoutMs ?? 8000);
    socket.onopen = () => {
      if (!sendRoomCommand(socket, command, id)) finish(false);
    };
    socket.onmessage = (message) => {
      try {
        const received = receiveRoomMessage(message.data);
        if (received.kind === "response" && received.id === id)
          finish(received.outcome.ok);
      } catch {
        /* Not ours or not readable: keep waiting for the answer. */
      }
    };
    socket.onclose = () => finish(false);
  });
}

/**
 * One command to a room you don't have open (the Home Inbox, the user center's asks): over the content API
 * (POST /api/rpc, room.command), as the room socket runs it. It is not a read of the room and does not make you
 * online. True when the room accepted it. Only when /api/rpc answers 404 (the data flow is off for you: the kill
 * switch DATAFLOW_WSME=off) does it go as before, over a short-lived look at the room (/ws/:id?peek=1).
 */
export async function sendRoomCommandOnceHttp(
  room: string,
  thread: string,
  command: RoomCommand,
  options: {
    fetcher?: (input: string, init?: RequestInit) => Promise<Response>;
    /** The fallback over the room socket (tests). */
    once?: typeof sendRoomCommandOnce;
    href?: string;
  } = {},
): Promise<boolean> {
  // The browser's fetch through the typed content API client, as the app's own (application/browser.ts).
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const out = await createContentRpcClient(fetcher).call("room.command", {
    room,
    command,
  });
  if (out.ok) return true;
  if (out.error.message !== "http 404") return false;
  const url = new URL(
    `/ws/${encodeURIComponent(room)}?t=${encodeURIComponent(thread)}&peek=1&lite=1`,
    options.href ?? globalThis.location?.href ?? "http://localhost/",
  );
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return (options.once ?? sendRoomCommandOnce)(url.href, command);
}
