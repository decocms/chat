// The strip at the top of a phone's room (web/features/phone-bar/strip): what it has in a thread, a conversation and a
// room, and that the files of a thread are as before for everybody else.
import { expect, test } from "bun:test";
import { appOpenCard } from "../shared/appCard";
import type { Attachment, Message, Pin, Room } from "../shared/room";
import { threadFiles } from "../web/features/file-viewer/threadFiles";
import {
  pinnedApps,
  sameApp,
  threadStrip,
} from "../web/features/phone-bar/strip/items";

const file = (id: string, name: string, ts: number, type = "image/png") =>
  ({ id, name, ts, type, size: 10, author: "ana@example.test" }) as Attachment;
const message = (id: number, ts: number, more: Partial<Message>) =>
  ({ id, ts, thread: "t1", text: "", ...more }) as Message;
const room = (messages: Message[], more: Partial<Room> = {}) =>
  ({
    messages,
    origins: [],
    epics: [{ id: "t1" }],
    ...more,
  }) as unknown as Room;
const names = (items: ReturnType<typeof threadStrip>) =>
  items.map(({ kind, label }) => `${kind} ${label}`);

test("a thread has its files and its apps, the newest first and each one time", () => {
  const card = JSON.stringify(
    appOpenCard("Placar", "apps/placar.html · app da sala", "room/placar"),
  );
  const at = room([
    message(1, 1, { files: [file("a", "fluxo.pdf", 1)] }),
    message(2, 2, { files: [file("b", "fluxo.pdf", 2)] }),
    message(3, 3, { files: [file("c", "apps/placar.html", 3, "text/html")] }),
    message(4, 4, { card }),
    message(5, 5, { text: "Veja:\n[[app:room/plano|g]]\nfim" }),
    message(6, 6, { text: "[[app:room/apagado]]", deleted: 7 }),
    message(7, 7, { text: "[[app:room/outra]]", thread: "main" }),
  ]);
  const items = threadStrip(at, "t1");
  expect(names(items)).toEqual(["app plano", "app Placar", "file fluxo.pdf"]);
  expect(items[2]).toMatchObject({ id: "b", count: 2 });
  expect(items[1]).toMatchObject({
    app: { connection: "room", tool: "placar" },
  });
  // What everybody else has over the chat did not change.
  expect(threadFiles(at, "t1").map(({ file }) => file.name)).toEqual([
    "apps/placar.html",
    "fluxo.pdf",
  ]);
});

test("a conversation has what was sent in it, and everybody else's has none", () => {
  const at = room([
    message(1, 1, { thread: "main", files: [file("a", "nota.md", 1)] }),
  ]);
  expect(names(threadStrip(at, "main"))).toEqual(["file nota.md"]);
  expect(threadFiles(at, "main")).toEqual([]);
  expect(threadStrip(room([]), "main")).toEqual([]);
  expect(threadStrip(at, "gone")).toEqual([]);
});

test("the strip has at most twelve things", () => {
  const many = Array.from({ length: 20 }, (_, i) =>
    message(i, i, { text: `[[app:room/app-${i}]]` }),
  );
  const items = threadStrip(room(many), "t1");
  expect(items).toHaveLength(12);
  expect(items[0]!.label).toBe("app-19");
});

test("a room has the apps that it pinned, and no other pin", () => {
  const pins = [
    { id: "1", kind: "app", ref: "room/placar", title: "Placar do piloto" },
    { id: "2", kind: "link", ref: "https://example.test" },
    { id: "3", kind: "file", ref: "f1", title: "Nota" },
    { id: "4", kind: "live", ref: "https://live.example.test" },
    { id: "5", kind: "app", ref: "0123456789ab/report?team=a" },
    { id: "6", kind: "app", ref: "room/gone" },
  ] as Pin[];
  const items = pinnedApps({
    pins,
    files: [file("f", "apps/placar.html", 1, "text/html")],
    filesAll: true,
  });
  expect(items.map(({ id, label }) => [id, label])).toEqual([
    ["1", "Placar do piloto"],
    ["5", "report"],
  ]);
  expect(items[1]).toMatchObject({
    pinned: true,
    app: { connection: "0123456789ab", tool: "report", args: { team: "a" } },
  });
  expect(pinnedApps({})).toEqual([]);
});

test("the app on screen is the one with the same arguments", () => {
  const one = { connection: "room", tool: "a", args: { x: "1" } };
  expect(sameApp(one, { ...one })).toBe(true);
  expect(sameApp(one, { connection: "room", tool: "a" })).toBe(false);
  expect(sameApp(one, null)).toBe(false);
});
