// A tile dragged over the rail: the tiles under the pointer, where the drop goes, and the words beside the pointer
// (Pamela, mock "pastas-descoberta").
import type { RoomSummary } from "../home/model";
import {
  folderLabel,
  folderOf,
  type RailFolder,
  type RailHit,
  type RailIntent,
  type RailShape,
} from "./railFolders";
import type { Copy } from "./types";

/** The tile a drop is about: what is dragged, and the rail it was lifted from. */
export type RailDrag = {
  dragging: string | null;
  intent: RailIntent | null;
  from: RailShape;
};

function memberHit(element: HTMLElement, box: DOMRect, source: string) {
  const id = element.dataset.railMember ?? "";
  const folder = element.dataset.railIn ?? "";
  const hit: RailHit = {
    id,
    kind: "room",
    in: folder,
    top: box.top,
    bottom: box.bottom,
  };
  return id !== source && folder !== source ? [hit] : [];
}

function rootHit(
  element: HTMLElement,
  box: DOMRect,
  source: string,
  isOpen: (folder: string) => boolean,
) {
  const id = element.dataset.railItem ?? "";
  if (id === source) return [];
  const kind = element.dataset.railKind === "folder" ? "folder" : "room";
  const head =
    kind === "folder" && isOpen(id)
      ? element
          .querySelector("[data-rail-folder-head]")
          ?.getBoundingClientRect()
      : undefined;
  const hit: RailHit = {
    id,
    kind,
    in: null,
    top: box.top,
    bottom: box.bottom,
    ...(head ? { head: { top: head.top, bottom: head.bottom } } : {}),
  };
  return [hit];
}

/** The tiles under the pointer, read from the rail as drawn now (not the dragged one, nor dnd-kit's placeholder). */
export function railHits(
  list: HTMLElement | null,
  source: string,
  isOpen: (folder: string) => boolean,
): RailHit[] {
  if (!list) return [];
  return [
    ...list.querySelectorAll<HTMLElement>(
      "[data-rail-item], [data-rail-member]",
    ),
  ].flatMap((element) => {
    if (element.closest("[data-dnd-placeholder]")) return [];
    const box = element.getBoundingClientRect();
    if (!box.height) return [];
    return element.dataset.railMember
      ? memberHit(element, box, source)
      : rootHit(element, box, source, isOpen);
  });
}

/** What the drop would do, drawn on the rail: the room or folder it would go into gets an outline. */
export function dropTarget({ dragging, intent, from }: RailDrag) {
  if (!dragging || !intent) return null;
  if (intent.kind === "combine") return intent.target;
  return intent.in !== null && intent.in !== folderOf(from, dragging)
    ? intent.in
    : null;
}

function folderName(
  id: string,
  from: RailShape,
  rail: {
    books: readonly RoomSummary[];
    folders: readonly RailFolder[];
    t: Copy;
  },
) {
  const item = from.find((item) => "folder" in item && item.folder === id);
  const rooms =
    item && "folder" in item
      ? item.rooms.flatMap(
          (id) => rail.books.find((room) => room.id === id) ?? [],
        )
      : [];
  const folder = rail.folders.find((folder) => folder.id === id);
  return (
    (folder ? folderLabel(folder, rooms) : rooms[0]?.title) ?? rail.t("Pasta")
  );
}

/** What a drop does now, said beside the pointer: on a room "Solte para criar uma pasta", on a folder "Solte para mover
 *  para <Nome>", out of its folder "Solte para tirar de <Nome>". */
export function dropHint(
  { dragging, intent, from }: RailDrag,
  rail: {
    shape: RailShape;
    books: readonly RoomSummary[];
    folders: readonly RailFolder[];
    t: Copy;
  },
) {
  if (!dragging || !intent) return null;
  const { t } = rail;
  const joins = (folder: string) => ({
    icon: "folder" as const,
    text: t("Solte para mover para {name}", {
      name: folderName(folder, from, rail),
    }),
  });
  const home = folderOf(from, dragging);
  if (intent.kind === "combine")
    return rail.shape.some(
      (item) => "folder" in item && item.folder === intent.target,
    )
      ? joins(intent.target)
      : {
          icon: "folder-plus" as const,
          text: t("Solte para criar uma pasta"),
        };
  if (intent.in !== null && intent.in !== home) return joins(intent.in);
  if (intent.in === null && home)
    return {
      icon: "log-out-01" as const,
      text: t("Solte para tirar de {name}", {
        name: folderName(home, from, rail),
      }),
    };
  return null;
}
