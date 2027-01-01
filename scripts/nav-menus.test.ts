import { expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import {
  folderById,
  folderChoices,
} from "../web/features/app-navigation/menus/folders";

const room = (id: string, folder: string | null, position: number) => ({
  id,
  title: `Sala ${id}`,
  rail_folder: folder,
  position,
  created_at: 0,
});
const me = {
  email: "ana@x.co",
  books: [room("b", "f", 2), room("a", "f", 1), room("c", null, 0)],
  folders: [
    { id: "f", name: null, tint: "odd", position: 1 },
    { id: "g", name: "Casa", tint: "blue", position: 2 },
  ],
} as unknown as MeResult;

test("Mover para pasta: folders with rooms, under the name that the rail shows", () => {
  expect(folderChoices(me)).toEqual([
    { id: "f", name: "Sala a", rooms: 2, tint: folderChoices(me)[0]!.tint },
  ]);
  expect(folderChoices(null)).toEqual([]);
});

test("a folder's menu: its rooms in the rail's order, and one name", () => {
  const found = folderById(me, "f", "pt");
  expect(found?.rooms.map((one) => one.id)).toEqual(["a", "b"]);
  expect(found?.name).toBe("Sala a");
  expect(folderById(me, "g", "pt")).toMatchObject({ name: "Casa", rooms: [] });
  expect(folderById(me, "gone", "pt")).toBeNull();
});
