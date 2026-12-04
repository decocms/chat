// Who may drive the agent browser (docs/agent-browser.md): one switch for this computer (on by default) and, for each
// room, the human's "Aprovar" to the first ask there, kept until they revoke it. In ~/.deco-chat/browser.json (0600),
// read again on each call, so `deco-chat browser revoke|off` works at once on a running hub. Every change takes a lock
// file (cli/fileLock.ts) and writes a temporary file that it renames over the old one: the hub's grant and a
// `deco-chat browser off` at the same moment both land, and a reader never sees half a file.
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { withLockSync } from "./fileLock";

export type RoomGrant = { at: number; message_id?: number };
/** rooms has no prototype (Object.create(null)), and it is read only with Object.hasOwn: a room id such as
 *  "constructor" is not a grant. */
export type BrowserAccess = { enabled: boolean; rooms: Record<string, RoomGrant> };

export const accessFile = (home: string) => join(home, "browser.json");
const ROOM = /^[a-z0-9]{6,40}$/;

/** The settings, or the defaults (on, no room) when the file is missing or broken. */
export function readAccess(home: string): BrowserAccess {
  try {
    const raw = JSON.parse(readFileSync(accessFile(home), "utf8")) as { enabled?: unknown; rooms?: unknown };
    const rooms = Object.create(null) as Record<string, RoomGrant>;
    if (raw.rooms && typeof raw.rooms === "object")
      for (const [id, g] of Object.entries(raw.rooms as Record<string, { at?: unknown; message_id?: unknown }>))
        if (ROOM.test(id) && typeof g?.at === "number") rooms[id] = { at: g.at, ...(typeof g.message_id === "number" ? { message_id: g.message_id } : {}) };
    return { enabled: raw.enabled !== false, rooms };
  } catch {
    return { enabled: true, rooms: Object.create(null) as Record<string, RoomGrant> };
  }
}

export function writeAccess(home: string, access: BrowserAccess): void {
  const f = accessFile(home);
  mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
  // In the same folder, so the rename is atomic (never across filesystems).
  const tmp = `${f}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify({ enabled: access.enabled, rooms: { ...access.rooms } }, null, 2), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, f);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

/** Change the settings: under the lock, read, edit, write. Returns the new settings. */
export function editAccess(home: string, edit: (a: BrowserAccess) => void, lock: { waitMs?: number } = {}): BrowserAccess {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  return withLockSync(
    `${accessFile(home)}.lock`,
    () => {
      const a = readAccess(home);
      edit(a);
      writeAccess(home, a);
      return a;
    },
    { waitMs: lock.waitMs ?? 5000, staleMs: 30_000 },
  );
}

/** Whether this room has the human's grant (an own key: never one of Object.prototype's). */
export const hasRoom = (access: BrowserAccess, room: string) => ROOM.test(room) && Object.hasOwn(access.rooms, room);

export const grantRoom = (home: string, room: string, message_id?: number, now = Date.now()) =>
  editAccess(home, (a) => {
    if (ROOM.test(room)) a.rooms[room] = { at: now, ...(message_id ? { message_id } : {}) };
  });

/** Revoke one room, or every room with "all". Returns the rooms that were revoked. */
export function revokeRoom(home: string, room: string): string[] {
  let gone: string[] = [];
  editAccess(home, (a) => {
    gone = room === "all" ? Object.keys(a.rooms) : hasRoom(a, room) ? [room] : [];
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
  return hasRoom(access, room) ? { ok: true } : { ok: false, why: "ask" };
}

/** The ask posted in the room. It opens like the plugin's permission asks (src/privateAsk.ts), so the room keeps it
 *  private to the human, shows Aprovar / Negar, and "Aprovar tudo" applies to it as to any permission ask. The opener
 *  "⏸ Seu Claude pede permissão" is that marker, matched as is by the server and the web: keep it, even for Codex. */
export const askText = (room: string, cli = "deco-chat") =>
  [
    "⏸ Seu Claude pede permissão: **browser deste computador** · abrir uma janela do Chrome, navegar em qualquer site e digitar, também em páginas logadas, até você revogar.",
    "Your agent asks to use this computer's browser: open a Chrome window, go to any site and type, also on signed-in pages, until you revoke it.",
    `\`${cli} browser revoke ${room}\``,
    "",
    "Só vale a resposta da sua conta logada aqui.",
    "Only the answer from your signed-in account counts.",
  ].join("\n");
