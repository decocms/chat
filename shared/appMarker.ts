/** An MCP app on a line of its own, in a doc or a message: `[[app:<connection>/<tool>?a=b|m]]`, or a room app
 *  `[[app:room/<name>|g]]` (the file apps/<name>.html). Groups: connection, tool, args, size (p, m or g). */
export const APP_MARKER =
  /^\[\[app:([\w-]+)\/([\w.-]+)(?:\?([^\s|\]]{1,1000}))?(?:\|([pmg]))?\]\]$/i;

/** The text with each marker line as "App: <tool>", for a preview or a push (no raw marker). */
export const appMarkerText = (text: string) =>
  text.includes("[[app:")
    ? text
        .split("\n")
        .map((line) => {
          const found = APP_MARKER.exec(line.trim());
          return found ? `App: ${found[2]}` : line;
        })
        .join("\n")
    : text;
