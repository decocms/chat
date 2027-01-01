import { describe, expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import type { Facts } from "../shared/state/types";
import { createApplicationCopy } from "../web/features/application/copy";
import { standIn } from "../web/features/home/model";
import { railDrawing } from "../web/features/app-navigation/rail/drawing";
import { dropHint, dropTarget } from "../web/features/app-navigation/rail/drop";
import type {
  RailIntent,
  RailShape,
} from "../web/features/app-navigation/railFolders";

const facts: Facts = {
  rooms: new Map(),
  folders: [],
  conversations: new Map(),
};
/** A room with an agent of yours is on the rail; one without is quiet. */
const room = (id: string, active: boolean, tint: string | null = null) => ({
  ...standIn(id, []),
  dm: undefined,
  title: `Sala ${id}`,
  tint,
  agent_on: active ? 1 : 0,
});
const me = {
  email: "ana@x.co",
  books: [
    room("a", true, "blue"),
    room("b", true, "blue"),
    room("quiet", false),
    room("c", true),
    room("d", false),
  ],
  folders: [{ id: "f", name: "Casa", tint: null, position: 1 }],
} as unknown as MeResult;
const shape: RailShape = [
  { room: "a" },
  { room: "b" },
  { room: "quiet" },
  { folder: "f", rooms: ["c", "d"] },
];
const draw = (roomId: string | null = null, open = false, rail = shape) =>
  railDrawing(rail, me, facts, roomId, () => open);

describe("the rail as drawn", () => {
  test("neighbours of one colour are one group, and a folder breaks it", () => {
    expect(
      draw().tiles.map(({ id, joinsBefore, joinsAfter, first }) => [
        id,
        joinsBefore,
        joinsAfter,
        first,
      ]),
    ).toEqual([
      ["a", false, true, true],
      ["b", true, false, false],
      ["f", false, false, false],
    ]);
  });

  test("the quiet rooms fold: Outras salas for the loose ones, +N in a folder", () => {
    const { quiet, ids, tiles } = draw();
    expect(quiet).toEqual(["quiet"]);
    expect(ids).toEqual(["a", "b", "f", "c"]);
    expect(tiles.at(-1)?.entry).toMatchObject({ kind: "folder", quiet: 1 });
  });

  test("an open +N shows every room in its place, and keeps its count", () => {
    const { ids, tiles } = draw(null, true);
    expect(ids).toEqual(["a", "b", "f", "c", "d"]);
    expect(tiles.at(-1)?.entry).toMatchObject({ kind: "folder", quiet: 1 });
  });

  test("the room on screen stays", () => {
    expect(draw("quiet").ids).toEqual(["a", "b", "quiet", "f", "c"]);
  });

  test("a folder that the server does not know yet is drawn; a room that left is not", () => {
    const { tiles } = draw(null, false, [
      { room: "gone" },
      { folder: "new", rooms: ["a", "gone"] },
      { folder: "empty", rooms: ["gone"] },
    ]);
    expect(tiles.map((tile) => tile.id)).toEqual(["new"]);
    expect(tiles[0]?.entry).toMatchObject({
      folder: { id: "new", name: null },
      rooms: [{ id: "a" }],
    });
  });
});

describe("a drop on the rail", () => {
  const t = createApplicationCopy("pt");
  const say = (dragging: string, intent: RailIntent) => {
    const drag = { dragging, intent, from: shape };
    return [dropTarget(drag), dropHint(drag, shape, me, t)?.text ?? null];
  };
  test("says what it does, and outlines where it goes", () => {
    expect(say("a", { kind: "combine", target: "b" })).toEqual([
      "b",
      "Solte para criar uma pasta",
    ]);
    expect(say("a", { kind: "combine", target: "f" })).toEqual([
      "f",
      "Solte para mover para Casa",
    ]);
    expect(say("a", { kind: "place", in: "f", before: "c" })).toEqual([
      "f",
      "Solte para mover para Casa",
    ]);
    expect(say("c", { kind: "place", in: null, before: "a" })).toEqual([
      null,
      "Solte para tirar de Casa",
    ]);
  });
  test("a new place in the same list says nothing", () => {
    expect(say("c", { kind: "place", in: "f", before: null })).toEqual([
      null,
      null,
    ]);
    expect(say("a", { kind: "place", in: null, before: null })).toEqual([
      null,
      null,
    ]);
  });
});
