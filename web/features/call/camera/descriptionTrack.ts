/** What a live picture shows now, as a WebVTT file. A live picture has no end, so the one cue lasts as long as a cue
 *  can: a change gives a new file. */
export function descriptionTrack(says: string): string {
  // In a cue, a blank line or an arrow ends the text, and `&` and `<` start a mark.
  const text = says
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\s+/g, " ")
    .trim();
  return `data:text/vtt;charset=utf-8,${encodeURIComponent(
    `WEBVTT\n\n00:00.000 --> 99:59:59.000\n${text}\n`,
  )}`;
}
