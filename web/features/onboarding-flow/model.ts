import type { FlowCopyKey } from "./copy";

/** The onboarding flow preview (`/?preview=onboarding-flow`): screens of the real product (public/onboarding-flow/,
 *  made by scripts/onboarding-flow-screens.ts) joined by arrows, as in Figma. */
export type FrameId =
  | "login"
  | "welcome"
  | "rooms"
  | "tour"
  | "webInbox"
  | "webCopied"
  | "webConsent"
  | "deskInbox"
  | "deskAgents"
  | "agentOnline"
  | "inbox";
export type Lane = "web" | "desktop" | "shared";
/** `changed`: this pull request changes that screen. `proposal`: the screen is not the agreed flow yet. */
export type FrameMark = "changed" | "proposal";
export type FlowFrame = {
  id: FrameId;
  x: number;
  y: number;
  lane: Lane;
  /** Its screenshot, under public/. */
  image: string;
  label: FlowCopyKey;
  mark?: FrameMark;
};
export type FlowArrow = { from: FrameId; to: FrameId; label: FlowCopyKey };
export type Band = {
  lane: "web" | "desktop";
  x: number;
  y: number;
  width: number;
  height: number;
  title: FlowCopyKey;
  note: FlowCopyKey;
};
/** A 1440x900 screenshot at half size. */
export const FRAME_W = 720;
export const FRAME_H = 450;
const GAP = 160;
const WEB_Y = 120;
const DESK_Y = 1320;
const MID_Y = (WEB_Y + DESK_Y) / 2;
const col = (i: number) => i * (FRAME_W + GAP);
const shot = (name: string) => `/onboarding-flow/${name}.png`;
export const FRAMES: readonly FlowFrame[] = [
  {
    id: "login",
    x: col(0),
    y: MID_Y,
    lane: "shared",
    image: shot("01-login"),
    label: "frameLogin",
  },
  {
    id: "welcome",
    x: col(1),
    y: MID_Y,
    lane: "shared",
    image: shot("02-welcome"),
    label: "frameWelcome",
  },
  {
    id: "rooms",
    x: col(2),
    y: MID_Y,
    lane: "shared",
    image: shot("03-rooms"),
    label: "frameRooms",
  },
  {
    id: "tour",
    x: col(3),
    y: MID_Y,
    lane: "shared",
    image: shot("04-tour"),
    label: "frameTour",
  },
  {
    id: "webInbox",
    x: col(4),
    y: WEB_Y,
    lane: "web",
    image: shot("05-web-inbox"),
    label: "frameWebInbox",
    mark: "changed",
  },
  {
    id: "webCopied",
    x: col(5),
    y: WEB_Y,
    lane: "web",
    image: shot("06-web-copied"),
    label: "frameWebCopied",
    mark: "changed",
  },
  {
    id: "webConsent",
    x: col(6),
    y: WEB_Y,
    lane: "web",
    image: shot("07-web-consent"),
    label: "frameWebConsent",
  },
  {
    id: "deskInbox",
    x: col(4),
    y: DESK_Y,
    lane: "desktop",
    image: shot("10-desk-inbox"),
    label: "frameDeskInbox",
  },
  {
    id: "deskAgents",
    x: col(5),
    y: DESK_Y,
    lane: "desktop",
    image: shot("11-desk-agents"),
    label: "frameDeskAgents",
    mark: "proposal",
  },
  {
    id: "agentOnline",
    x: col(7),
    y: MID_Y,
    lane: "shared",
    image: shot("08-agent-online"),
    label: "frameAgentOnline",
  },
  {
    id: "inbox",
    x: col(8),
    y: MID_Y,
    lane: "shared",
    image: shot("09-inbox"),
    label: "frameInbox",
  },
];
export const ARROWS: readonly FlowArrow[] = [
  { from: "login", to: "welcome", label: "arrowEnter" },
  { from: "welcome", to: "rooms", label: "arrowContinue" },
  { from: "rooms", to: "tour", label: "arrowContinue" },
  { from: "tour", to: "webInbox", label: "arrowWeb" },
  { from: "tour", to: "deskInbox", label: "arrowDesk" },
  { from: "webInbox", to: "webCopied", label: "arrowCopy" },
  { from: "webCopied", to: "webConsent", label: "arrowPasted" },
  { from: "webConsent", to: "agentOnline", label: "arrowAllow" },
  { from: "deskInbox", to: "deskAgents", label: "arrowLigar" },
  { from: "deskAgents", to: "agentOnline", label: "arrowOnline" },
  { from: "agentOnline", to: "inbox", label: "arrowInbox" },
];
const BAND_PAD = 80;
const bandX = col(4) - BAND_PAD;
const bandW = col(7) - GAP / 2 - bandX;
export const BANDS: readonly Band[] = [
  {
    lane: "web",
    x: bandX,
    y: WEB_Y - 150,
    width: bandW,
    height: FRAME_H + 230,
    title: "laneWeb",
    note: "laneWebNote",
  },
  {
    lane: "desktop",
    x: bandX,
    y: DESK_Y - 150,
    width: bandW,
    height: FRAME_H + 230,
    title: "laneDesk",
    note: "laneDeskNote",
  },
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
