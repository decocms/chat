import type { FlowCopyKey } from "./copy";

/** The onboarding flow preview (`/?preview=onboarding-flow`): the chat-first onboarding (Rafael, thread 346655ee, msg
 *  229) as a Figma-like board. A screen that the product has is its screenshot (public/onboarding-flow/); a proposed
 *  screen is drawn live with the app's components (FlowScreen.svelte) and says "proposta". */
export type FrameId =
  | "login"
  | "welcome"
  | "webCopy"
  | "webWait"
  | "deskFound"
  | "deskWait"
  | "online"
  | "rooms"
  | "howTo"
  | "skip";
export type Lane = "web" | "desktop" | "skip" | "shared";
export type FlowFrame = {
  id: FrameId;
  x: number;
  y: number;
  lane: Lane;
  label: FlowCopyKey;
  /** A screenshot of the product, under public/. Without it, the frame is a proposal drawn live. */
  image?: string;
};
export type FlowArrow = { from: FrameId; to: FrameId; label: FlowCopyKey };
export type Band = {
  lane: "web" | "desktop" | "skip";
  x: number;
  y: number;
  width: number;
  height: number;
  title: FlowCopyKey;
  note: FlowCopyKey;
};
/** A 1080x675 screen at two thirds (a 1440x900 screenshot fits the same frame). */
export const SCREEN_W = 1080;
export const SCREEN_H = 675;
export const FRAME_W = 720;
export const FRAME_H = 450;
const GAP = 160;
const WEB_Y = 120;
const DESK_Y = 1320;
const MID_Y = (WEB_Y + DESK_Y) / 2;
const SKIP_Y = 2160;
const col = (i: number) => i * (FRAME_W + GAP);
const shot = (name: string) => `/onboarding-flow/${name}.png`;
export const FRAMES: readonly FlowFrame[] = [
  {
    id: "login",
    x: col(0),
    y: MID_Y,
    lane: "shared",
    label: "frameLogin",
    image: shot("01-login"),
  },
  {
    id: "welcome",
    x: col(1),
    y: MID_Y,
    lane: "shared",
    label: "frameWelcome",
    image: shot("02-welcome"),
  },
  {
    id: "webCopy",
    x: col(2),
    y: WEB_Y,
    lane: "web",
    label: "frameWebCopy",
    image: shot("03-web-waiting"),
  },
  {
    id: "webWait",
    x: col(3),
    y: WEB_Y,
    lane: "web",
    label: "frameWebWait",
    image: shot("04-web-late"),
  },
  {
    id: "deskFound",
    x: col(2),
    y: DESK_Y,
    lane: "desktop",
    label: "frameDeskFound",
    image: shot("05-desk-found"),
  },
  {
    id: "deskWait",
    x: col(3),
    y: DESK_Y,
    lane: "desktop",
    label: "frameDeskWait",
  },
  {
    id: "online",
    x: col(4),
    y: MID_Y,
    lane: "shared",
    label: "frameOnline",
    image: shot("06-online"),
  },
  {
    id: "rooms",
    x: col(5),
    y: MID_Y,
    lane: "shared",
    label: "frameRooms",
    image: shot("07-rooms"),
  },
  {
    id: "howTo",
    x: col(6),
    y: MID_Y,
    lane: "shared",
    label: "frameHowTo",
    image: shot("08-created"),
  },
  {
    id: "skip",
    x: col(2),
    y: SKIP_Y,
    lane: "skip",
    label: "frameSkip",
    image: shot("09-skip"),
  },
];
export const ARROWS: readonly FlowArrow[] = [
  { from: "login", to: "welcome", label: "arrowEnter" },
  { from: "welcome", to: "webCopy", label: "arrowWeb" },
  { from: "welcome", to: "deskFound", label: "arrowDesk" },
  { from: "welcome", to: "skip", label: "arrowSkip" },
  { from: "webCopy", to: "webWait", label: "arrowPasted" },
  { from: "webWait", to: "online", label: "arrowAllowed" },
  { from: "deskFound", to: "deskWait", label: "arrowConnect" },
  { from: "deskWait", to: "online", label: "arrowOnline" },
  { from: "online", to: "rooms", label: "arrowNext" },
  { from: "rooms", to: "howTo", label: "arrowNext" },
];
const BAND_PAD = 80;
const bandX = col(2) - BAND_PAD;
const bandW = col(4) - GAP / 2 - bandX;
const band = (
  lane: Band["lane"],
  y: number,
  title: FlowCopyKey,
  note: FlowCopyKey,
): Band => ({
  lane,
  x: bandX,
  y: y - 150,
  width: bandW,
  height: FRAME_H + 300,
  title,
  note,
});
export const BANDS: readonly Band[] = [
  band("web", WEB_Y, "laneWeb", "laneWebNote"),
  band("desktop", DESK_Y, "laneDesk", "laneDeskNote"),
  band("skip", SKIP_Y, "laneSkip", "laneSkipNote"),
];
export type Box = { x: number; y: number; width: number; height: number };
/** Everything on the board, with a margin. */
export function boardBox(margin = 80): Box {
  const xs = [
    ...FRAMES.flatMap((f) => [f.x, f.x + FRAME_W]),
    ...BANDS.flatMap((b) => [b.x, b.x + b.width]),
  ];
  const ys = [
    ...FRAMES.flatMap((f) => [f.y - 40, f.y + FRAME_H]),
    ...BANDS.flatMap((b) => [b.y, b.y + b.height]),
  ];
  const x = Math.min(...xs) - margin,
    y = Math.min(...ys) - margin;
  return {
    x,
    y,
    width: Math.max(...xs) + margin - x,
    height: Math.max(...ys) + margin - y,
  };
}
const frame = (id: FrameId) => {
  const found = FRAMES.find((f) => f.id === id);
  if (!found) throw new Error(`Unknown frame ${id}`);
  return found;
};
/** An arrow from the right edge of one frame to the left edge of the next, and where its label sits. */
export function arrowGeometry(arrow: FlowArrow): {
  path: string;
  mid: { x: number; y: number };
} {
  const a = frame(arrow.from),
    b = frame(arrow.to);
  const x1 = a.x + FRAME_W,
    y1 = a.y + FRAME_H / 2,
    x2 = b.x - 8,
    y2 = b.y + FRAME_H / 2;
  const bend = Math.max(40, (x2 - x1) / 2);
  return {
    path: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
    mid: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
  };
}

// ---- the view: pan and zoom ----

/** The board's offset on screen and its scale. */
export type View = { x: number; y: number; scale: number };
export const MIN_SCALE = 0.08;
export const MAX_SCALE = 2;
const clampScale = (scale: number) =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
/** The whole board in the screen, centered. */
export function fitView(
  board: Box,
  screen: { width: number; height: number },
  padding = 32,
): View {
  const scale = clampScale(
    Math.min(
      (screen.width - padding * 2) / board.width,
      (screen.height - padding * 2) / board.height,
    ),
  );
  return {
    scale,
    x: (screen.width - board.width * scale) / 2 - board.x * scale,
    y: (screen.height - board.height * scale) / 2 - board.y * scale,
  };
}
/** Zoom by `factor`, keeping the board point under `at` (screen pixels) in place. */
export function zoomAt(
  view: View,
  at: { x: number; y: number },
  factor: number,
): View {
  const scale = clampScale(view.scale * factor),
    ratio = scale / view.scale;
  return {
    scale,
    x: at.x - (at.x - view.x) * ratio,
    y: at.y - (at.y - view.y) * ratio,
  };
}
export const panBy = (view: View, dx: number, dy: number): View => ({
  ...view,
  x: view.x + dx,
  y: view.y + dy,
});
/** The SVG `transform` of the board's group. */
export const viewTransform = (view: View) =>
  `translate(${view.x} ${view.y}) scale(${view.scale})`;
