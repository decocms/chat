// Who may drive the agent browser (docs/agent-browser.md): one switch for this computer (on by default) and, for each
// room, the human's "Aprovar" to the first ask there, kept until they revoke it. In ~/.deco-chat/browser.json (0600),
// read again on each call, so `deco-chat browser revoke|off` works at once on a running hub.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type RoomGrant = { at: number; message_id?: number };
export type BrowserAccess = { enabled: boolean; rooms: Record<string, RoomGrant> };

export const accessFile = (home: string) => join(home, "browser.json");
const ROOM = /^[a-z0-9]{6,40}$/;

/** The settings, or the defaults (on, no room) when the file is missing or broken. */
export function readAccess(home: string): BrowserAccess {
  try {
    const raw = JSON.parse(readFileSync(accessFile(home), "utf8")) as { enabled?: unknown; rooms?: unknown };
    const rooms: Record<string, RoomGrant> = {};
    if (raw.rooms && typeof raw.rooms === "object")
      for (const [id, g] of Object.entries(raw.rooms as Record<string, { at?: unknown; message_id?: unknown }>))
        if (ROOM.test(id) && typeof g?.at === "number") rooms[id] = { at: g.at, ...(typeof g.message_id === "number" ? { message_id: g.message_id } : {}) };
    return { enabled: raw.enabled !== false, rooms };
  } catch {
    return { enabled: true, rooms: {} };
  }
}

export function writeAccess(home: string, access: BrowserAccess): void {
  const f = accessFile(home);
  mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(access, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, f);
}

/** Change the settings: read, edit, write. Returns the new settings. */
export function editAccess(home: string, edit: (a: BrowserAccess) => void): BrowserAccess {
  const a = readAccess(home);
  edit(a);
  writeAccess(home, a);
  return a;
}

export const grantRoom = (home: string, room: string, message_id?: number, now = Date.now()) =>
  editAccess(home, (a) => {
    if (ROOM.test(room)) a.rooms[room] = { at: now, ...(message_id ? { message_id } : {}) };
  });

/** Revoke one room, or every room with "all". Returns the rooms that were revoked. */
export function revokeRoom(home: string, room: string): string[] {
  let gone: string[] = [];
  editAccess(home, (a) => {
    gone = room === "all" ? Object.keys(a.rooms) : a.rooms[room] ? [room] : [];
    for (const r of gone) delete a.rooms[r];
  });
  return gone;
}

export const setEnabled = (home: string, enabled: boolean) => editAccess(home, (a) => void (a.enabled = enabled));

/** What a call in this room may do now: run, or the reason it may not. */
export type Gate = { ok: true } | { ok: false; why: "off" | "no_room" | "ask" };
export function gate(access: BrowserAccess, room: string | undefined): Gate {
  if (!access.enabled) return { ok: false, why: "off" };
  if (!room || !ROOM.test(room)) return { ok: false, why: "no_room" };
  return access.rooms[room] ? { ok: true } : { ok: false, why: "ask" };
}

/** The ask posted in the room. It opens like the plugin's permission asks (src/privateAsk.ts), so the room keeps it
 *  private to the human, shows Aprovar / Negar, and "Aprovar tudo" applies to it as to any permission ask. */
export const askText = (room: string, cli = "deco-chat") =>
  [
    "⏸ Seu Claude pede permissão: **browser deste computador** · abrir uma janela do Chrome, navegar em qualquer site e digitar, também em páginas logadas, até você revogar.",
    "Your agent asks to use this computer's browser: open a Chrome window, go to any site and type, also on signed-in pages, until you revoke it.",
    `\`${cli} browser revoke ${room}\``,
    "",
    "Só vale a resposta da sua conta logada aqui.",
  ].join("\n");
