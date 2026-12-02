// Who may call the hub on loopback (cli/deco-chat.ts hub): only a process of this person on this machine. The hub
// writes a random token in ~/.deco-chat/hub.json (0600, like the session); every local caller (listen, the runner,
// `herdr --verbose`, `call read_room` in shadow mode) sends it in a header. A web page can't: it can't read the file,
// its request has an Origin header, and a DNS-rebinding page has another Host. No CORS headers, ever.
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

export const HUB_TOKEN_HEADER = "x-deco-chat-hub";
export const newHubToken = () => randomBytes(32).toString("hex");

/** The request is from a local caller that read hub.json: right Host, no Origin, the token. */
export function hubRequestOk(headers: IncomingHttpHeaders, port: number, token: string): boolean {
  const host = headers.host ?? "";
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  if (headers.origin !== undefined) return false;
  const sent = headers[HUB_TOKEN_HEADER];
  if (typeof sent !== "string" || !token || sent.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(sent), Buffer.from(token));
}
