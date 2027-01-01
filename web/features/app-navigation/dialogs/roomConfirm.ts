import type { MeResult } from "../../../../shared/schemas";
import { archiveScopeOf } from "../../../../shared/roomArchive";
import { homeIssue, homeText, type HomeLanguage } from "../../home/copy";
import { dmEntry, type RoomSummary } from "../../home/model";

export type ConfirmKind = "archive" | "leave" | "delete";

/** A room (not a DM or a group) is archived for everyone (shared/roomArchive.ts). */
const archiveWords = (
  room: RoomSummary | undefined,
  me: MeResult | null,
  lang: HomeLanguage,
) => {
  const forAll = !!room && archiveScopeOf(room) === "room";
  const help = forAll ? "archiveRoomHelp" : "archiveHelp";
  return {
    title: room?.dm
      ? homeText(lang, "archiveDmTitle", {
          title: dmEntry(me, room.id)?.name ?? "",
        })
      : homeText(lang, "archiveTitle", { title: room?.title ?? "" }),
    help: homeText(lang, room?.dm ? "archiveDmHelp" : help),
    action: homeText(lang, forAll ? "archiveRoomAction" : "archiveAction"),
    forAll,
  };
};

/** What the dialog asks before you archive, leave or delete a room: `forAll` = it is archived for everyone. */
export function confirmWords(
  kind: ConfirmKind,
  room: RoomSummary | undefined,
  me: MeResult | null,
  lang: HomeLanguage,
) {
  if (kind === "archive") return archiveWords(room, me, lang);
  if (kind === "leave")
    return {
      title: homeText(lang, "leaveTitle"),
      help: homeText(lang, "leaveHelp"),
      action: homeText(lang, "leaveAction"),
      forAll: false,
    };
  return {
    title: homeText(lang, "deleteTitle", { title: room?.title ?? "" }),
    help: homeText(lang, "deleteHelp"),
    action: homeText(lang, "deleteAction"),
    forAll: false,
  };
}

/** Why it did not go. */
export function confirmIssue(
  kind: ConfirmKind,
  error: string,
  lang: HomeLanguage,
) {
  if (kind === "archive")
    return homeIssue(lang, error, "Não deu para arquivar a sala.");
  if (kind === "leave")
    return homeIssue(lang, error, "Não deu para sair da sala.");
  return homeIssue(lang, error, "Não deu para apagar a sala.");
}
