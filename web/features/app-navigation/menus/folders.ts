import type { MeResult } from "../../../../shared/schemas";
import { createApplicationCopy } from "../../application/copy";
import type { HomeLanguage } from "../../home/copy";
import { orderedRooms } from "../../home/model";
import { folderLabel, railEntries } from "../railFolders";
import { knownTint } from "../tints";

/** "Mover para pasta ›": your folders in rail order, each with the one name the rail shows and its rooms. */
export const folderChoices = (me: MeResult | null) =>
  railEntries(me?.books ?? [], me?.folders ?? []).flatMap((entry) =>
    entry.kind === "folder"
      ? [
          {
            id: entry.folder.id,
            tint: knownTint(entry.folder.tint),
            name: folderLabel(entry.folder, entry.rooms),
            rooms: entry.rooms.length,
          },
        ]
      : [],
  );

/** A folder with its rooms, in order, and the one name that it shows. Null: you have no such folder. */
export function folderById(
  me: MeResult | null,
  id: string | undefined,
  lang: HomeLanguage,
) {
  const folder = me?.folders?.find((folder) => folder.id === id);
  if (!folder) return null;
  const rooms = orderedRooms(
    me?.books.filter((room) => room.rail_folder === folder.id) ?? [],
  );
  const name =
    folderLabel(folder, rooms) ?? createApplicationCopy(lang)("Pasta");
  return { folder, rooms, name };
}
