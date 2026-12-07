// The deprecated routes (docs/content-rpc.md, "The old routes"). The Worker records one `legacy_use` event per kind,
// person and day (src/legacy.ts), so the owner can see when a route has no users and can go
// (scripts/legacy-report.ts).

/** The event name in D1 `events`. */
export const LEGACY_EVENT = "legacy_use";

/** Each kind and the path that it counts. */
export const LEGACY_KINDS = {
  route_ws_room:
    "the deprecated room socket /ws/:id was opened (dim v: room, call, peek, cli <major.minor>, or cli old; dim client: LEGACY_CLIENTS)",
  route_ws_me:
    "the deprecated /ws-me (the old name of /realtime) was opened (dim v: none, cli <major.minor>, or cli old; dim client: LEGACY_CLIENTS)",
} as const;
export type LegacyKind = keyof typeof LEGACY_KINDS;

/** The dim `client` of the route_* kinds: who opened the route, from its User-Agent (src/legacy.ts legacyClient).
 *  Rows before Dec 2026 have no client, and their v says "web room", "web call", "web peek" or "web" for any client. */
export const LEGACY_CLIENTS = [
  "web",
  "ios",
  "android",
  "desktop",
  "cli",
  "other",
] as const;
export type LegacyClient = (typeof LEGACY_CLIENTS)[number];
