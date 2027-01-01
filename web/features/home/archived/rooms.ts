import type {
  ArchivedForAll,
  ArchivedResult,
} from "../../../../shared/schemas";
import { homeText, type HomeLanguage } from "../copy";

/** The rooms you archived only for yourself: "Minhas", and your DMs and group conversations under their own heading. */
export function archivedGroups(books: ArchivedResult["books"]) {
  return {
    mine: books.filter((room) => !room.dm && !room.group),
    dms: books.filter((room) => room.dm || room.group),
  };
}
const count = (members: string | null) =>
  members ? members.split(",").length : 0;
/** A room archived for everyone, in one line: who did it and when, how many people, and if you are not one of them. */
export function archivedLine(
  room: ArchivedForAll,
  me: string | undefined,
  lang: HomeLanguage,
  ago: (time: number) => string,
) {
  const when = ago(room.archived_at),
    members = count(room.members);
  return [
    room.archived_by === me
      ? homeText(lang, "archivedByYou", { when })
      : homeText(lang, "archivedBy", {
          who:
            room.archived_by_name?.split(" ")[0] ||
            room.archived_by?.split("@")[0] ||
            "",
          when,
        }),
    members === 1
      ? homeText(lang, "archivedMember")
      : homeText(lang, "archivedMembers", { n: members }),
    ...(room.member ? [] : [homeText(lang, "archivedNotMember")]),
  ].join(" · ");
}
