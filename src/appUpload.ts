// app_open right after the upload of the same room app (src/agent.ts): the upload's message already shows the app's card,
// so app_open only opens the app (review of decocms/chat#1766).
import { storedFileRefs } from "./bookMessages";

/** The files of a person's newest shown line in a thread. ?1 = the thread, ?2 = the person. */
export const LAST_LINE_FILES_SQL = `SELECT files FROM messages
  WHERE thread = ? AND author = ? AND deleted IS NULL AND private_to IS NULL ORDER BY id DESC LIMIT 1`;

/** The stored files of a line hold the room app apps/<app>.html. */
export const isAppUpload = (files: string | null | undefined, app: string) =>
  storedFileRefs(files).some((f) => f.name === `apps/${app}.html`);
