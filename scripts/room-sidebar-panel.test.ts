// The state of a room's sidebar (Sidebar.svelte) when an answer of the server comes after the room closed.
//   bun test scripts/room-sidebar-panel.test.ts
import { expect, test } from "bun:test";
import * as svelte from "svelte/internal/client";
import type { Room } from "../shared/room";
import type { SidebarProps } from "../web/app/sidebar";
import { createSidebarPanel } from "../web/features/room-sidebar/panel/panel.svelte";

const ME = "ana@example.test";
/** The panel of a room with its thread t1 open. `close`: the room goes, and its props with it (RoomScene). */
function roomOpen() {
  const notices: string[] = [],
    opened: string[] = [];
  let view: { sidebar: SidebarProps } | null = {
    sidebar: {
      room: {
        id: "sala",
        me: ME,
        members: [ME],
        epics: [],
      } as unknown as Room,
      thread: "t1",
      vb: { notice: (text: string) => void notices.push(text) },
      onopen: (id: string) => void opened.push(id),
      request: async () => ({ ok: true }),
    } as unknown as SidebarProps,
  };
  let panel!: ReturnType<typeof createSidebarPanel>;
  const stop = svelte.effect_root(() => {
    panel = createSidebarPanel(() => view!.sidebar, {
      unsent() {},
      sending() {},
    });
  });
  svelte.flush();
  const close = () => {
    stop();
    view = null;
  };
  return { close, notices, opened, panel };
}

test("in an open room, an answer shows its notice, and the open thread leaves for the main one", () => {
  const { close, notices, opened, panel } = roomOpen();
  panel.say("Feita");
  panel.leave("t2");
  expect(opened).toEqual([]);
  panel.leave("t1");
  expect(notices).toEqual(["Feita"]);
  expect(opened).toEqual(["main"]);
  close();
});
test("an answer that comes after the room closed does nothing", () => {
  const { close, notices, opened, panel } = roomOpen();
  close();
  panel.say("Feita");
  panel.leave("t1");
  panel.open("t2");
  expect(notices).toEqual([]);
  expect(opened).toEqual([]);
});
