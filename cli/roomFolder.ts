import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";

// The folder where the runner opens a room's agent, and the folder a person picks for it in "Seus agents" (POST /folder
// on the runner's loopback server). Pure file reads, no writes: cli/deco-chat.ts keeps the files.

/** The file that links a folder to a room. */
export const ROOM_LINK = ".deco-chat";

/** The first words of an agent's listen prompt: the room's name, so a list of recent sessions (Codex, Claude Code)
 *  shows which room each one is. Room members write the name, and it goes into a prompt: one line, no quotes, at most
 *  40 characters. "" when the room has no name. */
export function roomLead(title: string | undefined, room: string): string {
  const name = (title ?? "")
    .replace(/[\p{Cc}"`]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
  return name ? `Sala ${name} (${room}): ` : "";
}

/** The room in the text of a `.deco-chat` file. */
export const parseRoomLink = (text: string) => text.match(/^room_id=([a-z0-9]+)/m)?.[1];

/** The room that the folder's `.deco-chat` names, else undefined (no file, or no room in it). */
export function linkedRoomOf(dir: string): string | undefined {
  try {
    return parseRoomLink(readFileSync(join(dir, ROOM_LINK), "utf8"));
  } catch {
    return undefined;
  }
}

export const isRepo = (dir: string) => existsSync(join(dir, ".git"));

/** Files that do not make a folder hold work: the link, Finder's file, Claude Code's own settings folder. */
const NOT_WORK = new Set([ROOM_LINK, ".DS_Store", ".claude"]);

/** True when the folder holds nothing but the link (the runner made it). A folder that cannot be read is not bare. */
export function bareFolder(dir: string): boolean {
  try {
    return readdirSync(dir).every((n) => NOT_WORK.has(n));
  } catch {
    return false;
  }
}

const skipped = (n: string) => n.startsWith(".") || n === "node_modules" || n === "_archive";

/** Each folder under `root` (the root, then `depth` levels down) whose `.deco-chat` names the room, sorted by path. It
 *  reads at most `budget` folders. */
export function linkedFolders(root: string, room: string, depth = 2, budget = 2000): string[] {
  const out: string[] = [];
  let left = budget;
  const look = (dir: string, d: number) => {
    if (left-- <= 0) return;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    if (names.includes(ROOM_LINK) && linkedRoomOf(dir) === room) out.push(dir);
    if (d === 0) return;
    for (const n of names) if (!skipped(n)) look(join(dir, n), d - 1);
  };
  look(root, depth);
  return out.sort();
}

/** How the folder was found, for the app: `used` the saved one (or the one a person chose), `linked` a folder whose
 *  `.deco-chat` names the room, `slug` a folder with no repo (~/Projects/<title slug>, or one with nothing but the
 *  link), `new` a folder that does not exist yet. */
export type FolderHow = "used" | "linked" | "slug" | "new";

export type RoomFolder = { folder: string; how: FolderHow };

/**
 * The room's folder, in this order:
 * 1. The saved folder, when a person chose it in the app (`chosen`) and it still exists.
 * 2. The saved folder, when it is good: it exists and holds work (a repo or not). It never moves by itself: a repo that
 *    tracks `.deco-chat` links every clone and worktree of it to the same room, so a search finds several.
 * 3. When the saved folder is bad (missing, only the link, or the slug folder with no repo): the one folder under
 *    `projects` (two levels) whose `.deco-chat` names the room and that holds work, or the one repo among them.
 *    `/deco-chat:setup` writes that link. With two or more and no single repo, nothing is guessed: the app shows them
 *    as suggestions.
 * 4. The saved folder, when it exists.
 * 5. `slugFolder` (~/Projects/<title slug>).
 * `saved`: the folder in ~/.deco-chat/room-folders.json (or an older runner's herdr-core.json).
 */
export function resolveRoomFolder(o: {
  room: string;
  projects: string;
  slugFolder: string;
  saved?: string;
  chosen?: boolean;
}): RoomFolder {
  const { room, slugFolder } = o;
  const saved = o.saved && existsSync(o.saved) ? o.saved : undefined;
  if (saved && o.chosen) return { folder: saved, how: "used" };
  const empty = (folder: string) => !isRepo(folder) && (folder === slugFolder || bareFolder(folder));
  const how = (folder: string, found: FolderHow): FolderHow =>
    !existsSync(folder) ? "new" : empty(folder) ? "slug" : found;
  if (saved && !empty(saved)) return { folder: saved, how: "used" };
  const found = linkedFolders(o.projects, room).filter((f) => f !== saved && !empty(f));
  const repos = found.filter(isRepo);
  const pick = found.length === 1 ? found[0] : repos.length === 1 ? repos[0] : undefined;
  if (pick) return { folder: pick, how: "linked" };
  if (saved) return { folder: saved, how: how(saved, "used") };
  return { folder: slugFolder, how: how(slugFolder, linkedRoomOf(slugFolder) === room ? "linked" : "used") };
}

/** Why a folder that a person typed is refused. */
export type FolderError = "absolute" | "missing" | "notDir" | "outside" | "home" | "otherRoom";

/** The real path of a folder that a person typed for the room, or why it is refused: it must be absolute (after `~`),
 *  exist, be a folder inside the home folder (its real path) and not the home folder itself. A folder whose `.deco-chat`
 *  names another room is refused too: writing over it would move that room's link (and dirty a repo that tracks it). */
export function checkFolder(input: string, home: string, room: string): { folder: string } | { error: FolderError } {
  let p = input.trim();
  if (p.length > 1024) return { error: "absolute" };
  if (p === "~") p = home;
  else if (p.startsWith("~/")) p = join(home, p.slice(2));
  if (!p || !isAbsolute(p)) return { error: "absolute" };
  let real: string;
  try {
    real = realpathSync(p);
    if (!statSync(real).isDirectory()) return { error: "notDir" };
  } catch {
    return { error: "missing" };
  }
  let realHome = home;
  try {
    realHome = realpathSync(home);
  } catch {}
  if (real === realHome) return { error: "home" };
  if (!real.startsWith(realHome.endsWith(sep) ? realHome : realHome + sep)) return { error: "outside" };
  const other = linkedRoomOf(real);
  if (other && other !== room) return { error: "otherRoom" };
  return { folder: real };
}

/**
 * Up to `max` folders to offer in the app: the folders under `projects` (two levels) whose `.deco-chat` names the room
 * and that hold work, then the git repos under `conductor` (~/conductor/workspaces: `<repo>` or `<repo>/<workspace>`),
 * the newest first. Never `current`, never a folder linked to another room. The conductor scan reads at most
 * `budget` folders.
 */
export function folderSuggestions(o: {
  room: string;
  projects: string;
  conductor: string;
  current?: string;
  max?: number;
  budget?: number;
}): string[] {
  const max = o.max ?? 5;
  const out: string[] = [];
  const add = (f: string) => {
    if (out.length < max && f !== o.current && !out.includes(f)) out.push(f);
  };
  for (const f of linkedFolders(o.projects, o.room)) if (!bareFolder(f)) add(f);
  if (out.length >= max) return out;
  let left = o.budget ?? 60;
  const names = (dir: string) => {
    if (left-- <= 0) return [];
    try {
      return readdirSync(dir).filter((n) => !skipped(n));
    } catch {
      return [];
    }
  };
  const repos: string[] = [];
  for (const repo of names(o.conductor)) {
    const dir = join(o.conductor, repo);
    if (isRepo(dir)) repos.push(dir);
    else for (const w of names(dir)) if (isRepo(join(dir, w))) repos.push(join(dir, w));
  }
  const mtime = (f: string) => {
    try {
      return statSync(f).mtimeMs;
    } catch {
      return 0;
    }
  };
  const fresh = repos
    .filter((f) => {
      const linked = linkedRoomOf(f);
      return !linked || linked === o.room;
    })
    .map((f) => [f, mtime(f)] as const)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [f] of fresh) add(f);
  return out;
}

/** Claude Code's folder for a working folder's conversations (~/.claude/projects/<this>): each character that is not a
 *  letter or a digit becomes `-`. */
export const claudeProjectDir = (folder: string) => folder.replace(/[^a-zA-Z0-9]/g, "-");

/** A working folder's key in Claude Code's ~/.claude.json `projects`: on Windows Claude Code keys it with forward
 *  slashes (C:/Users/me/Projects/x), so a backslash key is never read and the trust question comes back every time. */
export const claudeProjectKey = (folder: string, platform: string = process.platform) =>
  platform === "win32" ? folder.replaceAll("\\", "/") : folder;
