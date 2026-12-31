/**
 * The browser app's diagnostics, for a person who has the console open. It is the console itself, so the console shows
 * the line that called it. Nothing here goes to the server: `web/features/rum/` does that.
 */
export const logger: Pick<Console, "info" | "warn" | "error"> = console;
