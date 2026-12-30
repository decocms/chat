import type { RoomTint } from "../home/api";
import { TINTS } from "../../../shared/schemas";

/** A room's color as a dot: the edit dialog's swatches (Gimenes #6163). */
export function tintDot(tint: RoomTint): string {
  switch (tint) {
    case null:
      return "border border-muted-foreground bg-background";
    case "blue":
      return "bg-room-tint-blue";
    case "green":
      return "bg-room-tint-green";
    case "yellow":
      return "bg-room-tint-yellow";
    case "orange":
      return "bg-room-tint-orange";
    case "pink":
      return "bg-room-tint-pink";
    case "purple":
      return "bg-room-tint-purple";
    default: {
      const unknown: never = tint;
      return unknown;
    }
  }
}

/** The text on a room color, for AA contrast (axe in `test:application:ci`): white only on purple, the one room color
 *  dark enough for it; dark on the others, where white is 1.8:1 (yellow) to 3.8:1 (blue). An idea of "Ícone da sala"
 *  (rooms/IconIdeaTile.svelte, rooms/images.ts). */
export function tintInk(tint: RoomTint): string {
  if (tint === null) return "text-foreground";
  return tint === "purple" ? "text-room-tint-foreground" : "text-room-tint-ink";
}

/** The color's name, in Portuguese; the caller translates it. */
export function tintName(tint: RoomTint): string {
  switch (tint) {
    case null:
      return "Sem cor";
    case "blue":
      return "Azul";
    case "green":
      return "Verde";
    case "yellow":
      return "Amarelo";
    case "orange":
      return "Laranja";
    case "pink":
      return "Rosa";
    case "purple":
      return "Roxo";
    default: {
      const unknown: never = tint;
      return unknown;
    }
  }
}

/** A color as text, for an icon in it: a folder's on the rail. No color is the muted text. */
export function tintText(tint: RoomTint): string {
  switch (tint) {
    case null:
      return "text-muted-foreground";
    case "blue":
      return "text-room-tint-blue";
    case "green":
      return "text-room-tint-green";
    case "yellow":
      return "text-room-tint-yellow";
    case "orange":
      return "text-room-tint-orange";
    case "pink":
      return "text-room-tint-pink";
    case "purple":
      return "text-room-tint-purple";
    default: {
      const unknown: never = tint;
      return unknown;
    }
  }
}

/** A stored tint, if it is one the app knows; anything else is no color. */
export const knownTint = (raw: string | null | undefined): RoomTint =>
  (TINTS as readonly string[]).includes(raw ?? "") ? (raw as RoomTint) : null;

/** Where a sidebar is: a room's color, or "inbox" (the rail's cube). */
export type PlaceTint = RoomTint | "inbox";

/** A sidebar in its place's color (Gui, sidebar "C · topo" with the edge, deco-chat-unified/mocks/sidebar-aba.html):
 *  `wash` and `line` are the header's background and hairline, `edge` the sidebar's outline (desktop). The Inbox takes the brand
 *  purple, the cube's top face and the nearest token to it. No color: nothing, the neutral hairlines stay. */
export function placeLook(tint: PlaceTint): {
  wash: string;
  line: string;
  edge: string;
} {
  switch (tint) {
    case null:
      return { wash: "", line: "", edge: "" };
    case "inbox":
      return {
        wash: "bg-brand-purple/12",
        line: "md:border-brand-purple",
        edge: "md:outline-1 md:outline-brand-purple",
      };
    case "blue":
      return {
        wash: "bg-room-tint-blue/12",
        line: "md:border-room-tint-blue",
        edge: "md:outline-1 md:outline-room-tint-blue",
      };
    case "green":
      return {
        wash: "bg-room-tint-green/12",
        line: "md:border-room-tint-green",
        edge: "md:outline-1 md:outline-room-tint-green",
      };
    case "yellow":
      return {
        wash: "bg-room-tint-yellow/12",
        line: "md:border-room-tint-yellow",
        edge: "md:outline-1 md:outline-room-tint-yellow",
      };
    case "orange":
      return {
        wash: "bg-room-tint-orange/12",
        line: "md:border-room-tint-orange",
        edge: "md:outline-1 md:outline-room-tint-orange",
      };
    case "pink":
      return {
        wash: "bg-room-tint-pink/12",
        line: "md:border-room-tint-pink",
        edge: "md:outline-1 md:outline-room-tint-pink",
      };
    case "purple":
      return {
        wash: "bg-room-tint-purple/12",
        line: "md:border-room-tint-purple",
        edge: "md:outline-1 md:outline-room-tint-purple",
      };
    default: {
      const unknown: never = tint;
      return unknown;
    }
  }
}
