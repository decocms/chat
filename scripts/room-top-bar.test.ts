import { expect, test } from "bun:test";
import {
  menuPanes,
  phonePanes,
} from "../web/features/room-shell/top-bar/panes";
import type { HeaderPlace } from "../web/features/room-shell/top-bar/place.svelte";
import {
  callLabel,
  phoneSubtitle,
} from "../web/features/room-shell/top-bar/words";

const t = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));
const place = (value: object) =>
  ({
    conversation: false,
    solo: false,
    channel: false,
    thread: "t1",
    ...value,
  }) as unknown as HeaderPlace;
const panes = (value: object) => {
  const { bar, menu } = phonePanes(place(value), false);
  return [bar, menu].map((items) => items.map((item) => item.pane));
};

test("a phone's pane buttons and ⋮ hold what the place has", () => {
  expect(panes({})).toEqual([
    ["doc", "people"],
    ["files", "apps", "reminders"],
  ]);
  // A DM and a group have no Doc and no Equipe.
  expect(panes({ conversation: true })).toEqual([
    [],
    ["files", "apps", "reminders"],
  ]);
  expect(panes({ solo: true })[0]).toEqual(["doc"]);
  // The chat channel is receive-only.
  expect(panes({ channel: true })[1]).toEqual(["files"]);
});

test("Mais has every pane but Doc, in its own order, and the side file last", () => {
  const items = (
    ["doc", "view", "reminders", "people", "files", "apps"] as const
  ).map((pane) => ({ pane, label: pane, icon: "file-02" as const, count: "" }));
  expect(menuPanes(items).map((item) => item.pane)).toEqual([
    "apps",
    "files",
    "people",
    "reminders",
    "view",
  ]);
});

test("a thread's line has its progress, and a DM's the person's presence", () => {
  const epic = { id: "t1", title: "Tema", tasks: [{ done: true }, {}] };
  const room = { book: {}, epics: [epic], online: [] };
  expect(phoneSubtitle(place({ room, epic }), 0, t)).toBe("1 de 2 tarefas");
  expect(
    phoneSubtitle(place({ room, epic: { ...epic, tasks: [] } }), 0, t),
  ).toBe("");
  const dm = { book: { dm: 1 }, epics: [], online: ["bia@x.test"] };
  const talk = { conversation: true, main: true, thread: "main", room: dm };
  expect(phoneSubtitle(place({ ...talk, peer: "bia@x.test" }), 0, t)).toBe(
    "online",
  );
  expect(phoneSubtitle(place({ ...talk, peer: "caio@x.test" }), 0, t)).toBe("");
});

test("the call names the other person of a DM", () => {
  const room = { names: { "bia@x.test": "Bia Souza" } };
  expect(callLabel(place({ room, peer: "bia@x.test" }), t)).toBe(
    "Ligar para Bia",
  );
  expect(callLabel(place({ room, peer: "caio@x.test" }), t)).toBe(
    "Ligar para caio",
  );
  expect(callLabel(place({ room, peer: null }), t)).toBe("Iniciar chamada");
});
