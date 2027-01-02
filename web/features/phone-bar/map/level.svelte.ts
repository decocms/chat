import type { PhoneLayer } from "../layers";
import type { RoomLayoutController } from "../../room-layout/types";
import { recordSettingsUsage } from "../../account/api";
import { Quiet } from "../quiet";

/** Which level of the map is drawn: what belongs to this page, or the room's pins. Made while the component
 *  starts (it has an effect). */
export class MapLevel {
  /** It stays drawn while the drawer slides shut. */
  shown = $state.raw<"map" | "pins">("map");
  /** Some of it is under the foot: a small phone, or large text. */
  more = $state.raw(false);
  #layout: () => RoomLayoutController;
  #layer: () => PhoneLayer | null;
  #quiet = new Quiet();
  guard = this.#quiet.guard;
  constructor(
    layout: () => RoomLayoutController,
    layer: () => PhoneLayer | null,
  ) {
    this.#layout = layout;
    this.#layer = layer;
    $effect.pre(() => {
      const level = layer();
      if (level !== "map" && level !== "pins") return;
      this.shown = level;
      this.#quiet.start();
    });
  }
  get open() {
    const layer = this.#layer();
    return layer === "map" || layer === "pins";
  }
  pins = () => {
    recordSettingsUsage({ section: "phone_bar", kind: "pins" });
    this.#layout().openLayer("pins");
  };
  /** From the pins to what belongs to this page. */
  back = () => this.#layout().layerBack();
  close = () => this.#layout().closeLayer();
  /** The drawer was dragged shut, its scrim was pressed, or Escape. */
  asked = (open: boolean) => {
    if (!open && this.open) this.close();
  };
  /** The end of what is in the drawer: while it is out of the scroller, there is more. */
  end = (node: HTMLElement) => {
    const observer = new IntersectionObserver(
      ([entry]) => (this.more = !entry!.isIntersecting),
      // The 4px under the last row (MapRooms) are not more.
      {
        root: node.parentElement!.parentElement,
        rootMargin: "0px 0px 4px 0px",
      },
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  };
}
