/**
 * The browser app's diagnostics, for a person who has the console open. Nothing here goes to the server:
 * `web/features/rum/` does that.
 *
 *     const log = createLogger("call");
 *     log.error("noise suppression failed", { error });
 *
 * Each line starts with its scope: type "[call]" in the console's filter. The message is a fixed text, so a search of
 * the code finds it. What changes goes in the details. Never put there what a person wrote, an email, a file's name or
 * content, a token, or the server's own text, which can have them: log its code (`failureDetails`, snackbar/errors.ts).
 */
export type LogDetails = Readonly<
  Record<string, string | number | boolean | null | undefined | Error>
>;
type Log = (message: string, details?: LogDetails) => void;
export type Logger = Readonly<Record<"info" | "warn" | "error", Log>>;

/** The scope is bound to the console's own functions, so the console shows the line that called, not a line here. */
export function createLogger(scope: string): Logger {
  const prefix = `[${scope}]`;
  return {
    info: console.info.bind(console, prefix),
    warn: console.warn.bind(console, prefix),
    error: console.error.bind(console, prefix),
  };
}
/** What a `catch` got, as an Error: the same object when it is one, so that its stack stays. */
export const asError = (thrown: unknown): Error =>
  thrown instanceof Error ? thrown : new Error(String(thrown));
