import type { SidebarBridge } from "../../../app/sidebar";
import type { Room } from "../../../../shared/room";
import { agentVia } from "../../../lib/components/agent";
import { isBot } from "../../chat/model";
import {
  arrangeList,
  roomFilter,
  type ListRowFacts,
  type RoomPill,
} from "../../list-pills/model";
import {
  openThreads,
  nextTask,
  scopedForYou,
  type InboxFace,
  type InboxRow,
  type ScopedForYou,
} from "../inbox";
import { inboxAsk } from "../threadAsk";
import type { ThreadRowAbout } from "../threadRow";

type Words = Pick<SidebarBridge, "t">;

/** What waits on you in the thread, as the Inbox says it. A done or dismissed thread asks nothing. */
export const askOf = (row: InboxRow, vb: SidebarBridge) =>
  row.need && !row.done && !row.dismissed
    ? inboxAsk(vb.waitsIn(row.epic.id))
    : null;

/** What a pill needs to know of a thread. */
export const factsOf =
  (vb: SidebarBridge) =>
  (row: InboxRow): ListRowFacts => ({
    at: row.at,
    unread: vb.boldIn(row.epic.id),
    waitsOnYou: !!askOf(row, vb),
    open: !row.done,
  });

/** What the row's tooltip says from what the room already has: the next task, who owns the thread and which agent
 *  works on it, why it is for you, and its age. */
export const aboutOf = (row: InboxRow, vb: SidebarBridge): ThreadRowAbout => ({
  status: row.status,
  next: nextTask(row.epic)?.title,
  owner: row.epic.owner ? vb.name(row.epic.owner) : null,
  busy: vb.epicBusy(row.epic),
  why: row.forYou ? row.why : null,
  opened: row.epic.created ? vb.ago(row.epic.created) : null,
});

/** The row's last line. */
export const lastOf = ({ last }: InboxRow) =>
  last && {
    author: last.author,
    text: last.text,
    kind: last.kind,
    agentName: last.agent_name,
    via: agentVia(last),
  };

export const badgeOf = (row: InboxRow, vb: SidebarBridge) =>
  row.done
    ? null
    : {
        waits: row.dismissed ? [] : vb.waitsIn(row.epic.id),
        count: row.dismissed ? 0 : vb.needsYouIn(row.epic.id),
        level: vb.notificationLevel?.(),
        // A thread for you has its news (u) in its number; any other is only bold, so the room's number stays the
        // sum of its threads.
        news: row.unread > 0,
      };

/** The room on each row's 50/50 icon. */
export const tileOf = (room: Room, icon: string | undefined) => ({
  title: room.book.title,
  icon: icon ?? null,
});

/** A face of the open-threads pill. */
export function faceSubject(face: InboxFace, vb: SidebarBridge) {
  if (face.kind === "person")
    return {
      kind: "person" as const,
      email: face.author,
      version: vb.avatarVersion(face.author),
    };
  if (face.kind === "bot") return { kind: "bot" as const };
  return face.kind === "vibe"
    ? { kind: "agent" as const, mark: "✦" }
    : {
        kind: "agent" as const,
        via: face.message ? agentVia(face.message) : null,
      };
}

export const openLabel = (count: number, vb: Words) =>
  count === 1
    ? vb.t("1 thread aberta")
    : vb.t("{n} threads abertas", { n: count });

type Listed = { rows: InboxRow[]; counts: { you: number } };

/** The room's rows with what the server says is for you, and how many they are. */
export function inYourScope<T extends Listed>(
  all: T,
  scope: ScopedForYou | undefined,
  preview: ReadonlySet<string>,
): Listed {
  if (!scope) return all;
  let you = 0;
  const rows = all.rows.map((row) => {
    const forYou = scopedForYou(row, scope, preview);
    if (forYou) you++;
    return forYou === row.forYou ? row : { ...row, forYou };
  });
  return { rows, counts: { ...all.counts, you } };
}

/** The local copy has more threads for you than the preview draws. */
export const moreHere = (
  rows: readonly InboxRow[],
  scope: ScopedForYou | undefined,
  preview: ReadonlySet<string>,
) =>
  !!scope &&
  !scope.complete &&
  rows.filter((row) => row.forYou && !row.need && !row.done && !row.dismissed)
    .length > preview.size;

/** The threads of the preview that the server did not say, as one value. */
export const missingIn = (
  preview: ReadonlySet<string>,
  scope: ScopedForYou | undefined,
) =>
  scope
    ? [...preview]
        .filter((id) => !scope.ids.has(id) && !scope.dismissed?.has(id))
        .sort()
        .join(",")
    : "";

/** The pill's threads, newest first (msg 4594). The open thread is never left out. */
export const pillRows = (
  rows: readonly InboxRow[],
  pill: RoomPill,
  vb: SidebarBridge,
  thread: string,
) =>
  arrangeList(
    rows.filter((row) => pill !== "you" || row.forYou),
    roomFilter(pill),
    factsOf(vb),
    (row) => row.epic.id === thread,
  );

/** "Pra você" with nothing in it: the room's open threads, and who posted in them last (openThreads). */
export const openElsewhere = (
  pill: RoomPill,
  whole: Listed,
  messages: Room["messages"],
) =>
  pill === "you" && !whole.counts.you
    ? openThreads(whole.rows, messages, isBot)
    : null;
