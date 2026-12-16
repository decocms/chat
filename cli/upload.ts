// `deco-chat upload <file>… [--message ..] [--thread ..] [--room ..] ['{json}']`: what to ask upload_link for. One file
// keeps the old call (filename, content_type); two or more ask for files[], so the room gets one message with all of
// them (one notification, not one per file).
import { basename } from "node:path";
import { MESSAGE_FILE_LIMIT, uploadType } from "../shared/composition";

const EXT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  html: "text/html",
  md: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  m4a: "audio/x-m4a",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
};

/** The type a file goes up with: a known extension, else uploadType (a work format keeps its type, other text is
 *  text, the rest a download). */
export function fileType(path: string): string {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  return Object.hasOwn(EXT_TYPES, ext)
    ? EXT_TYPES[ext]!
    : uploadType("", basename(path));
}

export type UploadPlan = {
  files: { path: string; filename: string; type: string }[];
  args: Record<string, unknown>;
};

export const UPLOAD_USAGE =
  "usage: deco-chat upload <file>... [--message ..] [--thread ..] [--room ..]";

/**
 * The files and upload_link's arguments, or the error to print. `positionals` are the words after `upload`; the last
 * one may be the JSON of `call` ({"thread":"<epic>","message":".."}): ignoring it once sent a screenshot to main.
 */
export function uploadPlan(
  positionals: string[],
  flag: (k: string) => string | undefined,
  exists: (path: string) => boolean,
): UploadPlan | { error: string } {
  const words = [...positionals];
  let json: Record<string, unknown> | undefined;
  const last = words.at(-1);
  if (last !== undefined && last.trimStart().startsWith("{") && !exists(last)) {
    words.pop();
    try {
      json = JSON.parse(last) as Record<string, unknown>;
    } catch {
      return { error: `not JSON: ${last}` };
    }
  }
  if (!words.length) return { error: UPLOAD_USAGE };
  const missing = words.find((w) => !exists(w));
  if (missing !== undefined)
    return { error: `no such file: ${missing}\n${UPLOAD_USAGE}` };
  if (words.length > MESSAGE_FILE_LIMIT)
    return {
      error: `at most ${MESSAGE_FILE_LIMIT} files in one message (got ${words.length})`,
    };
  const files = words.map((path) => ({
    path,
    filename: basename(path),
    type: fileType(path),
  }));
  const args: Record<string, unknown> =
    files.length === 1
      ? { filename: files[0]!.filename, content_type: files[0]!.type }
      : {
          files: files.map((f) => ({
            filename: f.filename,
            content_type: f.type,
          })),
        };
  if (flag("room")) args.room_id = flag("room");
  if (flag("message")) args.message = flag("message");
  if (flag("thread")) args.thread = flag("thread");
  if (json)
    for (const k of ["thread", "message", "room_id"])
      if (json[k] != null) args[k] = json[k];
  return { files, args };
}
