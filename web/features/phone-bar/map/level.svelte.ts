import type { PhoneLayer } from "../layers";
import type { RoomLayoutController } from "../../room-layout/types";
import { recordSettingsUsage } from "../../account/api";
import { BAR_GUARD_MS } from "../model";

/** Which level of the map is drawn: the places, or what you do to the thread or the room. Made while the component
 *  starts (it has an effect). */
export class MapLevel {
  /** It stays drawn while the drawer slides shut. */
  shown = $state.raw<"map" | "actions">("map");
  /** Some of it is under the foot: a small phone, or large text. */
  more = $state.raw(false);
  #layout: () => RoomLayoutController;
  #layer: () => PhoneLayer | null;
  #quietUntil = 0;
  constructor(
    layout: () => RoomLayoutController,
    layer: () => PhoneLayer | null,
  ) {
    this.#layout = layout;
    this.#layer = layer;
    $effect.pre(() => {
      const level = layer();
      if (level !== "map" && level !== "actions") return;
      this.shown = level;
      this.#quietUntil = performance.now() + BAR_GUARD_MS;
    });
  }
  get open() {
    const layer = this.#layer();
    return layer === "map" || layer === "actions";
  }
  /** A second tap of the finger that opened a level is not a press on what came up under it. */
  guard = (event: MouseEvent) => {
    if (event.detail === 0 || performance.now() >= this.#quietUntil) return;
    event.preventDefault();
    event.stopPropagation();
  };
  actions = () => {
    recordSettingsUsage({ section: "phone_bar", kind: "actions" });
    this.#layout().openLayer("actions");
  };
  /** From what you do here to the places. */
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
      { root: node.parentElement!.parentElement },
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  };
}
