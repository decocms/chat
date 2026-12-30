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

/** The top bar's place pill (room-shell/PlacePill.svelte; Pamela, deco.chat thread a2bc8406, mock "sidebar-box"):
 *  a 14% wash of the place's color behind it and a ring of that color at half around its icon. No color: the muted
 *  fill and no ring. `rail`: the same ring around the open place's tile on the rail (RailRing). */
export function placePill(tint: RoomTint): {
  wash: string;
  ring: string;
  rail: string;
} {
  switch (tint) {
    case null:
      return { wash: "bg-muted", ring: "", rail: "border-border" };
    case "blue":
      return {
        wash: "bg-room-tint-blue/14",
        ring: "outline-2 outline-room-tint-blue/50",
        rail: "border-room-tint-blue/50",
      };
    case "green":
      return {
        wash: "bg-room-tint-green/14",
        ring: "outline-2 outline-room-tint-green/50",
        rail: "border-room-tint-green/50",
      };
    case "yellow":
      return {
        wash: "bg-room-tint-yellow/14",
        ring: "outline-2 outline-room-tint-yellow/50",
        rail: "border-room-tint-yellow/50",
      };
    case "orange":
      return {
        wash: "bg-room-tint-orange/14",
        ring: "outline-2 outline-room-tint-orange/50",
        rail: "border-room-tint-orange/50",
      };
    case "pink":
      return {
        wash: "bg-room-tint-pink/14",
        ring: "outline-2 outline-room-tint-pink/50",
        rail: "border-room-tint-pink/50",
      };
    case "purple":
      return {
        wash: "bg-room-tint-purple/14",
        ring: "outline-2 outline-room-tint-purple/50",
        rail: "border-room-tint-purple/50",
      };
    default: {
      const unknown: never = tint;
      return unknown;
    }
  }
}
