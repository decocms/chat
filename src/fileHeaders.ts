import "server-only";
import { FILE_TYPES } from "../shared/composition";

// Uploaded HTML runs in an opaque origin: scripts may run (reports draw charts) but can't reach the site's
// cookies or storage, can't fetch anything, submit forms, open popups or navigate the top page. Images only from
// here or data: (no tracking pixels); fonts from Google Fonts. Only a room app (apps/<name>.html, opened by a
// click) may frame https pages (a live preview, e.g. a tunnel to someone's dev server); nested frames inherit the
// sandbox, so no forms or popups. Every other HTML (an embed drawn inside a message as soon as it's seen, a plain
// upload) frames nothing: a nested https frame is a request carrying whatever the page read through the bridge.
const htmlCsp = (frames: string) =>
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; " +
  `font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'none'; frame-src ${frames}; form-action 'none'; base-uri 'none'; frame-ancestors 'self'`;
const APP_CSP = htmlCsp("https:");
const HTML_CSP = htmlCsp("'none'");
/** A room app's stored name (src/rooms.ts storeFile). */
const ROOM_APP = /^apps\/[\w.-]{1,60}\.html$/i;
const FILE_CSP =
  "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";

export const fileHeaders = (type: string, name: string) => ({
  "content-type": FILE_TYPES.includes(type)
    ? type === "text/html"
      ? "text/html; charset=utf-8"
      : type.startsWith("text/")
        ? "text/plain; charset=utf-8"
        : type
    : "application/octet-stream",
  "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
  "x-content-type-options": "nosniff",
  "content-security-policy":
    type === "text/html"
      ? ROOM_APP.test(name)
        ? APP_CSP
        : HTML_CSP
      : FILE_CSP,
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cache-control": "private, max-age=86400",
  // A private cache is still shared by successive accounts in this browser.
  vary: "Cookie",
});
