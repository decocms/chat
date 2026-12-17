import "server-only";
import { DOWNLOAD_TYPES, FILE_TYPES, servedType } from "../shared/composition";

// Uploaded HTML runs in an opaque origin: scripts may run (reports draw charts) but can't reach the site's
// cookies or storage, can't fetch anything, submit forms, open popups or navigate the top page. Scripts, styles,
// fonts and images may also load from any https source (a CDN like Tailwind's); connect-src stays 'none'. It may frame https pages (a room app that shows a
// live preview, e.g. a tunnel to someone's dev server); nested frames inherit the sandbox, so no forms or popups.
// media-src is data:, blob: and https://www.decocms.com only (the site's songs at /music/<slug>.mp3, which answer byte
// ranges and allow a cross-origin load). A URL of the room's files would not play: the document has an opaque origin, so the
// browser sends no session cookie and the files route answers 401. An app gets the audio from the page (deco_chat_file).
const HTML_CSP =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; " +
  "font-src https: data:; img-src 'self' data: blob: https:; media-src data: blob: https://www.decocms.com; connect-src 'none'; frame-src https:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
const FILE_CSP =
  "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";

// Only FILE_TYPES open inline. A work format (DOWNLOAD_TYPES: office, iWork, zip, SVG, HEIC) keeps its own type but
// is a download; anything else (JS, an .exe…) is bytes only, as a download. Every file has nosniff and a sandbox CSP,
// so even an SVG opened by hand can't run script on the app's origin.
export const fileHeaders = (stored: string, name: string) => {
  const type = servedType(stored, name);
  return {
    "content-type": FILE_TYPES.includes(type)
      ? type === "text/html"
        ? "text/html; charset=utf-8"
        : type.startsWith("text/")
          ? "text/plain; charset=utf-8"
          : type
      : DOWNLOAD_TYPES.includes(type)
        ? type
        : "application/octet-stream",
    "content-disposition": `${FILE_TYPES.includes(type) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "x-content-type-options": "nosniff",
    "content-security-policy": type === "text/html" ? HTML_CSP : FILE_CSP,
    "referrer-policy": "no-referrer",
    "cross-origin-opener-policy": "same-origin",
    "cache-control": "private, max-age=86400",
    // A private cache is still shared by successive accounts in this browser.
    vary: "Cookie",
  };
};
