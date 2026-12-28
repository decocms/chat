import { expect, test } from "bun:test";
import { applicationRoute } from "../web/features/app-navigation/router";
import { createRoomLayout } from "../web/features/room-layout/controller";

function layout(
  initialMobile?: boolean,
  href = "http://x/b/aaaaaaaaaaaa?threads=1",
) {
  return createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed() {},
    initialMobile,
    browser: {
      href: () => href,
      state: () => null,
      history: { pushState() {}, replaceState() {}, back() {} },
      storage: null,
      schedule: () => 0,
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
}

test("the desktop opens an app in its side pane", () => {
  const owner = layout();
  owner.setPane("apps", { open: true });
  expect(owner.read()).toMatchObject({
    mobile: false,
    pane: "apps",
    documentVisible: true,
    sheet: null,
  });
});

test("a phone can open its threads list before the geometry mounts", () => {
  const owner = layout(true);
  owner.showThreads();
  expect(owner.read()).toMatchObject({ mobile: true, sheet: "side" });
});

test("a cold shared app link can open the sheet before the geometry mounts", () => {
  const href = "http://x/b/aaaaaaaaaaaa#app:room/resumo";
  const target = applicationRoute(href);
  expect(target).toMatchObject({
    kind: "room",
    target: { app: { connection: "room", tool: "resumo" } },
  });
  const owner = layout(true, href);
  owner.setPane("apps", { open: true });
  expect(owner.read()).toMatchObject({
    mobile: true,
    pane: "apps",
    sheet: "doc",
  });
});
