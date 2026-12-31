import type { CallPeer } from "../../../shared/room";
import { createCallToasts } from "./callToasts.svelte";
import { callColors, callGrid } from "./layout";
import { meetLink, meetMessage } from "./meet";
import { firstName, peopleIn } from "./people";
import { createRecordingMark } from "./recording.svelte";
import type { CallView } from "./session";
import type { CallStageProps } from "./types";

export type TileSize = "grid" | "big" | "small";

/** The call on the screen: whose picture is on the stage, the grid of the others, full screen and the camera's dialog.
 *  `props` gives the stage's props and `view` the call's state, read when they are needed. */
export function createStage(
  props: () => CallStageProps,
  view: () => CallView,
  openCameraDialog: () => void,
) {
  const people = $derived(peopleIn(props().room.call));
  const toasts = createCallToasts(props, view);
  const recording = createRecordingMark(
    () => props().room,
    () => people,
    view,
  );

  // ---- the shared screen ----
  const screenOf = (email: string) =>
    email === props().room.me ? view().own : (view().screens[email] ?? null);
  /** The screen I chose; else the first that someone shares; else my own, so I see what I share. */
  const shownBy = $derived.by(() => {
    const { watching, screens, own } = view();
    if (watching && screenOf(watching)) return watching;
    return Object.keys(screens)[0] || (own ? props().room.me : "");
  });
  const shown = $derived(shownBy ? screenOf(shownBy) : null);
  const sharesScreen = (peer: CallPeer) => !!peer.tracks?.includes("screen");

  // ---- the people ----
  /** The person I put on the stage (a click on a tile). Gone from the call: the grid again. */
  let pinned = $state.raw("");
  const pinnedPeer = $derived(people.find((peer) => peer.email === pinned));
  // The grid: as many columns as give each tile the most room, from the stage's own size.
  let gridWidth = $state.raw(0);
  let gridHeight = $state.raw(0);
  const grid = $derived(callGrid(people.length, gridWidth, gridHeight));
  const colors = $derived(callColors(people.map((peer) => peer.email)));

  // ---- full screen ----
  // Desktop: the stage alone goes to full screen, edge to edge, like a video app (Esc or the button brings the room
  // back as it was). Phones: the shared screen's video alone.
  let stage: HTMLElement | null = null;
  let video: HTMLVideoElement | null = null;
  let full = $state.raw(false);

  /** The Google Meet link, when the month's screen sharing is spent. */
  let link = $state.raw("");
  const meet = $derived(meetLink(link));

  return {
    /** What the stage was given: the room, the call, where it is and its texts. */
    get props() {
      return props();
    },
    get view() {
      return view();
    },
    get live() {
      return view().phase === "in";
    },
    get people() {
      return people;
    },
    get recording() {
      return recording.mark;
    },
    problem: toasts.problem,
    name: (email: string) => firstName(props().room, email),
    // ---- the shared screen ----
    get shown() {
      return shown;
    },
    get shownBy() {
      return shownBy;
    },
    screen(node: HTMLVideoElement) {
      video = node;
      return () => {
        video = null;
      };
    },
    // ---- the people ----
    get pinned() {
      return pinnedPeer;
    },
    get grid() {
      return grid;
    },
    get gridWidth() {
      return gridWidth;
    },
    set gridWidth(value: number) {
      gridWidth = value;
    },
    get gridHeight() {
      return gridHeight;
    },
    set gridHeight(value: number) {
      gridHeight = value;
    },
    colorOf: (email: string) => colors[email] ?? "bg-call-1",
    cameraOf: (email: string) =>
      email === props().room.me ? view().ownCam : (view().cams[email] ?? null),
    isMe: (email: string) => email === props().room.me,
    isSpeaking: (email: string) => view().speaking.includes(email),
    isSilenced: (email: string) => view().silenced.includes(email),
    isMuted: (peer: CallPeer) =>
      peer.email === props().room.me ? view().muted : !!peer.muted,
    sharesScreen,
    /** This person is the one on the stage: their screen, or their tile. */
    isOnStage: (email: string) =>
      shown ? shownBy === email : pinned === email,
    /** A click on a tile puts that person on the stage (and takes them off); with a screen on the stage, it picks whose
     *  screen. */
    press(peer: CallPeer) {
      if (!shown) pinned = pinned === peer.email ? "" : peer.email;
      else if (sharesScreen(peer)) props().call.watch(peer.email);
    },
    // ---- full screen ----
    frame(node: HTMLElement) {
      stage = node;
      return () => {
        stage = null;
      };
    },
    get full() {
      return full;
    },
    get canFull() {
      return !!props().fill || !!shown;
    },
    fullscreen() {
      if (!props().fill) return void video?.requestFullscreen();
      if (document.fullscreenElement) void document.exitFullscreen();
      else void stage?.requestFullscreen();
    },
    onfullscreenchange() {
      full = !!stage && document.fullscreenElement === stage;
    },
    // ---- the camera ----
    /** The camera's dialog opens over the page: out of full screen first, or it stays behind. */
    openCamera() {
      if (full) void document.exitFullscreen();
      openCameraDialog();
    },
    // ---- Google Meet ----
    get link() {
      return link;
    },
    set link(value: string) {
      link = value;
    },
    /** What was typed is a Meet link. */
    get canSendLink() {
      return !!meet;
    },
    sendLink() {
      if (!meet) return;
      const { room, send, call, t } = props();
      if (
        send({ t: "msg", thread: "main", text: meetMessage(room, meet, t) })
      ) {
        link = "";
        call.dismissLimit();
      }
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
