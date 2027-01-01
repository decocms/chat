import type { CallPeer } from "../../../../shared/room";
import type { CallStageProps } from "../CallStage.svelte";
import { callColors, callGrid } from "../layout";
import { firstName, peopleIn } from "../people";
import type { CallView } from "../session";

const sharesScreen = (peer: CallPeer) => !!peer.tracks?.includes("screen");

/** The people in the call and who is on the stage: a shared screen, one person, or everyone in a grid. */
export function createStagePeople(
  props: () => Pick<CallStageProps, "room" | "call">,
  view: () => CallView,
) {
  const list = $derived(peopleIn(props().room.call));
  const isMe = (email: string) => email === props().room.me;
  const name = (email: string) => firstName(props().room, email);

  const screenOf = (email: string) =>
    isMe(email) ? view().own : (view().screens[email] ?? null);
  /** The screen I chose; else the first that someone shares; else my own, so I see what I share. */
  const shownBy = $derived.by(() => {
    const { watching, screens, own } = view();
    if (watching && screenOf(watching)) return watching;
    return Object.keys(screens)[0] || (own ? props().room.me : "");
  });
  const shown = $derived(shownBy ? screenOf(shownBy) : null);

  /** The person I put on the stage (a click on a tile). Gone from the call: the grid again. */
  let pinned = $state.raw("");
  const pinnedPeer = $derived(list.find((peer) => peer.email === pinned));
  // The grid: as many columns as give each tile the most room, from the stage's own size.
  let width = $state.raw(0);
  let height = $state.raw(0);
  const grid = $derived(callGrid(list.length, width, height));
  const colors = $derived(callColors(list.map((peer) => peer.email)));

  return {
    get list() {
      return list;
    },
    /** The shared screen on the stage. */
    get shown() {
      return shown;
    },
    /** Whose screen it is; null: mine. */
    get sharer() {
      return isMe(shownBy) ? null : name(shownBy);
    },
    get pinned() {
      return pinnedPeer;
    },
    get grid() {
      return grid;
    },
    get width() {
      return width;
    },
    set width(value: number) {
      width = value;
    },
    get height() {
      return height;
    },
    set height(value: number) {
      height = value;
    },
    /** What a person's tile shows now. */
    tile(peer: CallPeer) {
      const { email } = peer;
      const { ownCam, cams, speaking, silenced, muted } = view();
      const mine = isMe(email);
      const sharing = sharesScreen(peer);
      return {
        email,
        name: name(email),
        color: colors[email] ?? "bg-call-1",
        mine,
        camera: mine ? ownCam : (cams[email] ?? null),
        speaking: speaking.includes(email),
        silenced: silenced.includes(email),
        muted: mine ? muted : !!peer.muted,
        sharing,
        /** This person is the one on the stage: their screen, or their tile. */
        onStage: shown ? shownBy === email : pinned === email,
        /** A click shows their screen. */
        picksScreen: !!shown && sharing,
      };
    },
    /** A click on a tile puts that person on the stage (and takes them off); with a screen on the stage, it picks whose
     *  screen. */
    press(peer: CallPeer) {
      if (!shown) pinned = pinned === peer.email ? "" : peer.email;
      else if (sharesScreen(peer)) props().call.watch(peer.email);
    },
  };
}
export type StagePeople = ReturnType<typeof createStagePeople>;
/** A person's tile. */
export type Tile = ReturnType<StagePeople["tile"]>;
export type TileSize = "grid" | "big" | "small";
