import { expect, test } from "bun:test";
import { flowText } from "../web/features/onboarding-flow/copy";
import {
  ARROWS,
  FRAMES,
  FRAME_H,
  FRAME_W,
  arrowGeometry,
  boardBox,
  fitView,
  zoomAt,
} from "../web/features/onboarding-flow/model";

test("each arrow joins two frames, left to right, with words in both languages", () => {
  const ids = new Set(FRAMES.map((frame) => frame.id));
  for (const arrow of ARROWS) {
    expect(ids.has(arrow.from) && ids.has(arrow.to)).toBe(true);
    expect(arrowGeometry(arrow).path.startsWith("M ")).toBe(true);
    expect(flowText("pt", arrow.label).length).toBeGreaterThan(0);
    expect(flowText("en", arrow.label).length).toBeGreaterThan(0);
  }
});

test("only the sign-in is a screenshot; the rest are proposals with words in both languages", () => {
  expect(
    FRAMES.filter((frame) => frame.image).map((frame) => frame.id),
  ).toEqual(["login"]);
  for (const frame of FRAMES) {
    expect(flowText("pt", frame.label).length).toBeGreaterThan(0);
    expect(flowText("en", frame.label).length).toBeGreaterThan(0);
  }
});

test("the welcome chat leads to web, desktop and skip", () => {
  const next = ARROWS.filter((arrow) => arrow.from === "welcome").map(
    (arrow) => arrow.to,
  );
  expect(next.sort()).toEqual(["deskFound", "skip", "webCopy"]);
});

test("no two frames overlap", () => {
  for (const a of FRAMES)
    for (const b of FRAMES) {
      if (a === b) continue;
      const apart =
        a.x + FRAME_W <= b.x ||
        b.x + FRAME_W <= a.x ||
        a.y + FRAME_H <= b.y ||
        b.y + FRAME_H <= a.y;
      expect(apart).toBe(true);
    }
});

test("fit shows the whole board, and zoom keeps the point under the pointer", () => {
  const board = boardBox(),
    screen = { width: 1600, height: 1000 },
    view = fitView(board, screen);
  expect(board.x * view.scale + view.x).toBeGreaterThanOrEqual(0);
  expect((board.x + board.width) * view.scale + view.x).toBeLessThanOrEqual(
    screen.width,
  );
  const at = { x: 400, y: 300 },
    before = {
      x: (at.x - view.x) / view.scale,
      y: (at.y - view.y) / view.scale,
    },
    zoomed = zoomAt(view, at, 2);
  expect((at.x - zoomed.x) / zoomed.scale).toBeCloseTo(before.x);
  expect((at.y - zoomed.y) / zoomed.scale).toBeCloseTo(before.y);
});
