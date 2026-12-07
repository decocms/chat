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
export const FILE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/html",
  "text/markdown",
  "text/plain",
  "text/csv",
  ...AUDIO_TYPES,
];
// Text formats that the viewer shows as plain text (a browser often gives them no type: .har, .log, .yaml).
const TEXT_EXT =
  /\.(har|json|jsonl|ndjson|log|ya?ml|xml|toml|ini|cfg|conf|tsv|sql|diff|patch|txt|md|markdown|csv)$/i;
const TEXT_TYPE =
  /^(text\/[\w.+-]+|application\/([\w.-]+\+)?(json|xml|yaml|x-yaml|ndjson|x-ndjson|toml|sql))$/;
/** The type a file is stored with: a supported type stays; other text becomes text/plain; anything else is
 * application/octet-stream, which is served only as a download (src/fileHeaders.ts). */
export function uploadType(type: string, name: string): string {
  const mime = type.split(";")[0]!.trim().toLowerCase();
  if (FILE_TYPES.includes(mime)) return mime;
  if (TEXT_EXT.test(name.trim()) || TEXT_TYPE.test(mime)) return "text/plain";
  return "application/octet-stream";
}
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
export const maxBytes = (type: string) =>
  type.startsWith("audio/") ? MAX_AUDIO_BYTES : MAX_FILE_BYTES;
export const MESSAGE_TEXT_LIMIT = 4000;
export const MESSAGE_FILE_LIMIT = 10;
export const POLL_QUESTION_LIMIT = 300;
export const POLL_OPTION_LIMIT = 200;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
