import type { Attachment, Message } from "../../../shared/room";

/**
 * A thing of the thread open in the Inbox: a file or an app of the room (an
 * attachment, or a room app `apps/<name>.html` named in the text as
 * `[[app:room/<name>]]` or by its path, or the `#app:room/<name>` button of an
 * app card: app_open), or the thread's doc. The thread's own "Abrir" on one
 * opens it full screen, with the others as tabs.
 */
export type ItemArtifact =
  | Readonly<{ kind: "file"; key: string; name: string; file: Attachment }>
  | Readonly<{ kind: "doc"; key: "doc"; name: string }>;

const APP_REF =
  /\[\[app:room\/([\w.-]+)\]\]|#app:room\/([\w.-]+)|\bapps\/([\w.-]+)\.html\b/g;

/** The newest version of each file name: what a name in the text opens. */
function latestByName(files: readonly Attachment[]) {
  const byName = new Map<string, Attachment>();
  for (const file of files) {
    const known = byName.get(file.name);
    if (!known || file.ts > known.ts) byName.set(file.name, file);
  }
  return byName;
}

/** The files a message carries or names: its attachments, then the room apps its text or its card names. */
export function messageArtifacts(
  message: Pick<Message, "files" | "text"> & Partial<Pick<Message, "card">>,
  known: readonly Attachment[],
): Attachment[] {
  const byName = latestByName(known);
  const out = [...(message.files ?? [])];
  const named = message.card
    ? `${message.text}\n${message.card}`
    : message.text;
  for (const match of named.matchAll(APP_REF)) {
    const file = byName.get(`apps/${match[1] ?? match[2] ?? match[3]}.html`);
    if (file && !out.some((item) => item.id === file.id)) out.push(file);
  }
  return out;
}

const fileArtifact = (file: Attachment): ItemArtifact => ({
  kind: "file",
  key: `file:${file.name}`,
  name: file.name.replace(/^apps\//, "").replace(/\.html$/, ""),
  file,
});

/**
 * Every thing of the thread, for the full screen's tabs: its files and apps
 * (one per name, newest first), then the doc when it has text.
 */
export function itemArtifacts(input: {
  /** The thread's messages, oldest first. */
  messages: readonly Message[];
  /** Every file the room knows (for the names in the text). */
  known: readonly Attachment[];
  doc?: string;
  docName: string;
}): ItemArtifact[] {
  const all: ItemArtifact[] = [];
  for (const message of [...input.messages].reverse()) {
    if (message.deleted) continue;
    for (const file of messageArtifacts(message, input.known)) {
      const item = fileArtifact(file);
      if (!all.some((other) => other.key === item.key)) all.push(item);
    }
  }
  if (input.doc?.trim())
    all.push({ kind: "doc", key: "doc", name: input.docName });
  return all;
}
