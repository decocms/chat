// `deco-chat watch --app`: the deco.chat app's supervisor, without a menu (decocms/chat-desktop builds its menu bar
// menu itself since 1.11.x: src/tray_menu.rs). The app runs `watch --app` as a child with a pipe on its stdin; this
// process writes nothing to stdout (its log lines go to stderr) and ends when the app does:
// - stdin ends or fails: the app quit, crashed or was killed (the pipe's writing end closes with its process), so a
//   `watch` never outlives its app (an orphan runner with no owner);
// - a `{"click":"quit"}` line: the app's "Sair" (what it sends `--menu` too). Any other line is ignored.
// The caller's `quit` exits the process; its exit handler stops the runner.

/** Reads the app's lines from `input` and calls `quit` once: on a quit line, or when `input` ends, closes or fails. */
export function appCore(input: NodeJS.ReadableStream, quit: () => void): void {
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    quit();
  };
  let buf = "";
  input.on("data", (chunk: Buffer | string) => {
    buf += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (isQuit(line)) return end();
    }
    if (buf.length > 65_536) buf = ""; // no newline for that long: not a line of the app's
  });
  input.on("end", end);
  input.on("close", end);
  input.on("error", end);
}

/** `{"click":"quit"}`, the app's "Sair". */
export function isQuit(line: string): boolean {
  try {
    return (JSON.parse(line) as { click?: unknown } | null)?.click === "quit";
  } catch {
    return false;
  }
}
