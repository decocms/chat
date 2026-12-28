// Static browser-safe limits only. Validation, authorization, normalization and storage remain in their existing owners.
export const AUDIO_TYPES = [
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/aac",
  "audio/x-aac",
  "audio/ogg",
  "audio/webm",
  "audio/flac",
  "audio/x-flac",
];
/** Images the app (and a browser) draws inline. Not SVG (it can carry script) nor HEIC (most browsers can't draw it). */
export const IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
];
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
/** Types served inline (src/fileHeaders.ts): they open in the app. */
export const FILE_TYPES = [
  ...IMAGE_TYPES,
  "application/pdf",
  "text/html",
  "text/markdown",
  "text/plain",
  "text/csv",
  ...AUDIO_TYPES,
  ...VIDEO_TYPES,
];
/** Work formats kept with their own type but served only as a download (Content-Disposition: attachment), never
 *  inline: office, OpenDocument, iWork, archives, RTF, SVG and HEIC. By extension, because browsers often send
 *  these with no type (iWork) or a generic one. */
// raw-text: MIME types below, not message text
export const DOWNLOAD_EXT: Readonly<Record<string, string>> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf",
  zip: "application/zip",
  key: "application/vnd.apple.keynote",
  numbers: "application/vnd.apple.numbers",
  pages: "application/vnd.apple.pages",
  svg: "image/svg+xml",
  heic: "image/heic",
  heif: "image/heif",
};
export const DOWNLOAD_TYPES = [...new Set(Object.values(DOWNLOAD_EXT))];
/** Inline types a browser may send with no type: picked by extension. */
const INLINE_EXT: Readonly<Record<string, string>> = {
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  html: "text/html",
  htm: "text/html",
};
/** An image the app draws (chat, viewer, files); any other image is a file card. */
export const previewImage = (type: string) =>
  IMAGE_TYPES.includes(type.split(";")[0]!.trim().toLowerCase());
// Text formats that the viewer shows as plain text (a browser often gives them no type: .har, .log, .yaml).
const TEXT_EXT =
  /\.(har|json|jsonl|ndjson|log|ya?ml|xml|toml|ini|cfg|conf|tsv|sql|diff|patch|txt|md|markdown|csv)$/i;
const TEXT_TYPE =
  /^(text\/[\w.+-]+|application\/([\w.-]+\+)?(json|xml|yaml|x-yaml|ndjson|x-ndjson|toml|sql))$/;
/** The type a file is stored with: an inline type stays; a known work format (DOWNLOAD_EXT) gets its own type; other
 * text becomes text/plain; anything else is application/octet-stream. Only FILE_TYPES are served inline; the rest
 * only as a download (src/fileHeaders.ts). */
export function uploadType(type: string, name: string): string {
  const mime = type.split(";")[0]!.trim().toLowerCase();
  if (FILE_TYPES.includes(mime)) return mime;
  const ext = (/\.(\w+)$/.exec(name.trim())?.[1] ?? "").toLowerCase();
  if (Object.hasOwn(DOWNLOAD_EXT, ext)) return DOWNLOAD_EXT[ext]!;
  if (DOWNLOAD_TYPES.includes(mime)) return mime;
  if (Object.hasOwn(INLINE_EXT, ext)) return INLINE_EXT[ext]!;
  if (TEXT_EXT.test(name.trim()) || TEXT_TYPE.test(mime)) return "text/plain";
  return "application/octet-stream";
}
/** The type a stored file is shown and served as: an .html file stored as application/octet-stream (uploaded before
 *  uploadType knew the extension) is HTML, so it opens in the viewer and is served with the HTML sandbox CSP. */
export function servedType(type: string, name: string): string {
  const mime = type.split(";")[0]!.trim().toLowerCase();
  return mime === "application/octet-stream" && /\.html?$/i.test(name.trim())
    ? "text/html"
    : type;
}
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
export const maxBytes = (type: string) =>
  type.startsWith("audio/") ? MAX_AUDIO_BYTES : MAX_FILE_BYTES;
/** The longest voice message. At the composer's bitrate it is about 2 MB, under STT_AUDIO_MAX. */
export const VOICE_MAX_MS = 5 * 60_000;
/** The levels kept with a voice message, for its waveform. */
export const VOICE_WAVE = 64;
export const MESSAGE_TEXT_LIMIT = 4000;
export const MESSAGE_FILE_LIMIT = 10;
export const POLL_QUESTION_LIMIT = 300;
export const POLL_OPTION_LIMIT = 200;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
