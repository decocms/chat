import type { MeResult } from "../../../../shared/schemas";
import { dropTarget, railHits } from "./drop";
import {
  applyIntent,
  dropIntent,
  folderOf,
  newFolderId,
  previewable,
  railEntries,
  sameShape,
  shapeOf,
  type RailIntent,
  type RailShape,
} from "../railFolders";

/** The rail as the account has it. */
const accountShape = (me: MeResult | null) =>
  shapeOf(railEntries(me?.books ?? [], me?.folders ?? []));

/**
 * Press and move a tile (a mouse moves 6 px; a finger holds 250 ms): it follows the pointer (SortableList, Gimenes
 * #3997 #4020). On another room's middle it makes a folder with it; on a folder's, it joins it; at an edge, it goes
 * before or after; out of a folder's block, it leaves the folder (like Discord). While a tile is dragged, the rail
 * shows where it would go in its own list (`shape`); a drop on a room, into a folder or out of one shows when it lands.
 */
export function createRailDrag(
  me: () => MeResult | null,
  rail: {
    isOpen(folder: string): boolean;
    save(next: RailShape): void;
  },
) {
  let list: HTMLElement | null = null;
  /** The rail when the tile was lifted. */
  let base: RailShape | null = null;
  let preview = $state.raw<RailShape | null>(null);
  let intent = $state.raw<RailIntent | null>(null);
  let dragging = $state.raw<string | null>(null);
  let pointer = $state.raw<{ x: number; y: number } | null>(null);

  const saved = $derived(accountShape(me()));
  const shape = () => preview ?? saved;
  const moved = () => ({ dragging, intent, from: base ?? shape() });
  const into = $derived(dropTarget(moved()));

  // A zero-size box at the pointer: the hint's anchor.
  const anchor = {
    getBoundingClientRect: (): DOMRect => {
      const x = pointer?.x ?? 0,
        y = pointer?.y ?? 0,
        box = { x, y, width: 0, height: 0 };
      return {
        ...box,
        top: y,
        left: x,
        right: x,
        bottom: y,
        toJSON: () => box,
      };
    },
  };

  return {
    /** The rail as drawn: the account's, or with the dragged tile where it would go. */
    get shape() {
      return shape();
    },
    /** The room or folder a drop would go into now. */
    get into() {
      return into;
    },
    /** What is dragged, where it would go, and the rail it comes from. */
    get moved() {
      return moved();
    },
    /** A tile follows the pointer now. */
    get active() {
      return !!pointer;
    },
    anchor,
    list(node: HTMLElement) {
      list = node;
      return () => {
        list = null;
      };
    },
    /** What SortableList reports. */
    manual: {
      move(id: string, x: number, y: number) {
        base ??= shape();
        dragging = id;
        pointer = { x, y };
        const folder = shape().some(
          (item) => "folder" in item && item.folder === id,
        );
        const next = dropIntent(
          { id, kind: folder ? "folder" : "room", in: folderOf(base, id) },
          y,
          railHits(list, id, rail.isOpen),
        );
        intent = next;
        if (next && previewable(base, id, next))
          preview = applyIntent(base, id, next, id);
      },
      drop(id: string, canceled: boolean) {
        const from = base,
          last = intent;
        base = null;
        intent = null;
        dragging = null;
        pointer = null;
        preview = null;
        if (canceled || !from || !last) return;
        const next = applyIntent(from, id, last, newFolderId());
        if (sameShape(next, from)) return;
        rail.save(next);
      },
    },
  };
}
