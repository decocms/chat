import type { Attachment, Room } from "../../../shared/room";

/** One file can come on two messages: it is one version. */
function newest(sent: readonly Attachment[]) {
  const versions = [...new Map(sent.map((file) => [file.id, file])).values()];
  versions.sort((a, b) => b.ts - a.ts);
  return { file: versions[0]!, count: versions.length };
}
/** The last files of a thread, each name one time with its newest version. The main conversation has none, unless the
 *  room is only a conversation (`conversation`: a DM, a group). */
export function threadFiles(room: Room, thread: string, conversation = false) {
  if (
    thread === "main"
      ? !conversation
      : !room.epics.some((epic) => epic.id === thread)
  )
    return [];
  const names = new Map<string, Attachment[]>();
  for (const message of [...room.messages, ...(room.origins || [])])
    if (message.thread === thread)
      for (const file of message.files || []) {
        const versions = names.get(file.name);
        if (versions) versions.push(file);
        else names.set(file.name, [file]);
      }
  return [...names.values()]
    .map(newest)
    .sort((a, b) => b.file.ts - a.file.ts)
    .slice(0, 8);
}
