import { recordSettingsUsage } from "../../account/api";
import type { ApplicationRoute } from "../../app-navigation/router";
import { docDecisionsOpen } from "../../documents/decisionsInDoc";
import type { MapPlace } from "../model";
import type { PhonePlace } from "../place.svelte";
import type { PhoneRoomMapProps } from "./types";

type TravelProps = Omit<PhoneRoomMapProps, "at" | "foot">;

/** Where a tap in the drawer, or on the bar's tabs, goes. Each one closes the map first, and waits for its history entry to go. */
export class MapTravel {
  #props: TravelProps;
  #at: PhonePlace;
  #route: () => ApplicationRoute;
  constructor(
    props: TravelProps,
    at: PhonePlace,
    route: () => ApplicationRoute,
  ) {
    this.#props = props;
    this.#at = at;
    this.#route = route;
  }
  /** Closes the map, then goes. */
  go(run: () => void) {
    const { current, layout } = this.#props;
    if (current()) layout.closeLayer(run);
  }
  /** The room's own page is its threads list (`?threads=1`): a pane over it closes to it. */
  #overThreads() {
    const route = this.#route();
    return (
      this.#props.header.thread === "main" &&
      route.kind === "room" &&
      !!route.target.threads
    );
  }
  #leave(run: () => void) {
    const { layout } = this.#props;
    // A pane's own entry closes first, so Back comes to the conversation.
    if (layout.read().sheet === "doc") {
      layout.closeSheet();
      if (layout.deferNavigation(run)) return;
    }
    run();
  }
  #navigate(target: { roomId: string; thread?: string }) {
    this.#leave(() =>
      this.#props.presentation.services.actions.navigate(target),
    );
  }
  #threads() {
    const { here } = this.#at,
      { header, layout } = this.#props;
    if (here === "threads") return;
    if (here !== "chat" && this.#overThreads()) layout.closeSheet();
    else header.onopenside();
  }
  #chat() {
    const { header, layout } = this.#props;
    if (header.thread !== "main")
      this.#navigate({ roomId: header.room.id, thread: "main" });
    else if (this.#overThreads()) header.onopenside(false);
    else if (this.#at.here !== "chat") layout.closeSheet();
  }
  /** A place of this room. */
  place = (place: MapPlace["id"]) => {
    const { onnewthread, onstartcall } = this.#props;
    if (place === "search") return this.search();
    if (place === "call") return this.start(onstartcall);
    if (place === "new") return onnewthread && this.go(onnewthread);
    this.go(() => {
      if (place === "threads") this.#threads();
      else if (place === "chat") this.#chat();
      else if (place !== this.#at.here) {
        if (place === "doc") docDecisionsOpen.set(false);
        this.#props.onPane(place);
      }
    });
  };
  /** A call starts in the press itself, then the drawer closes. */
  start(call: (() => void) | undefined) {
    const { current, layout } = this.#props;
    if (!call || !current()) return;
    call();
    layout.closeLayer();
  }
  /** From a pane back to the open thread. */
  thread = () =>
    this.go(() => {
      const { layout } = this.#props;
      if (layout.read().sheet) layout.closeSheet();
    });
  search = () =>
    this.go(() => {
      recordSettingsUsage({ section: "phone_bar", kind: "search" });
      if (this.#at.here !== "search") this.#props.onPane("search");
    });
  room = (roomId: string) => this.go(() => this.#navigate({ roomId }));
  inbox = () =>
    this.go(() => this.#leave(() => this.#props.presentation.oninbox?.()));
  agents = () => {
    const { onagents } = this.#props;
    if (onagents) this.go(onagents);
  };
}
