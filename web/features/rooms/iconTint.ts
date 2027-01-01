import { nearestTint, nearestTintOfColors } from "../../../shared/roomTint";
import { knownTint } from "../app-navigation/tints";
import { marble } from "../../lib/components/boring";
import type { RoomTint } from "../home/api";
import { readable, type Readable } from "svelte/store";

/**
 * A room's color when no member picked one (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"): the room color
 * nearest to its icon's main color (shared/roomTint.ts). The browser that uploads an icon works it out and sends it
 * (`x-icon-tint`), and the server keeps it on the room (`books.icon_tint`). An icon from before, or from an agent, has
 * none: the page works it out from the picture once (`guessIconTint`), and a room with no icon from its marble.
 */

/** The pixels a picture is read at: enough for its main color, cheap to read. */
const SIDE = 48;

async function pixelsOf(
  source: Blob | HTMLImageElement,
): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(source, {
    resizeWidth: SIDE,
    resizeHeight: SIDE,
  });
  try {
    const canvas = new OffscreenCanvas(SIDE, SIDE);
    const context = canvas.getContext("2d");
    if (!context) throw Error("canvas unavailable");
    context.drawImage(bitmap, 0, 0, SIDE, SIDE);
    return context.getImageData(0, 0, SIDE, SIDE).data;
  } finally {
    bitmap.close();
  }
}

/** The color of an icon about to be uploaded; null when it cannot be read (an ICO the browser does not decode). */
export async function iconTintOf(
  image: Blob | HTMLImageElement,
): Promise<RoomTint> {
  try {
    return nearestTint(await pixelsOf(image));
  } catch {
    return null;
  }
}

/** The upload's `x-icon-tint` header, or none. */
export async function iconTintHeader(
  image: Blob | null,
): Promise<{ "x-icon-tint"?: string }> {
  const tint = image ? await iconTintOf(image) : null;
  return tint ? { "x-icon-tint": tint } : {};
}

async function loadedTint(url: string): Promise<RoomTint> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return iconTintOf(image);
}

const guessed = new Map<string, Promise<RoomTint>>();

/** An icon's color from its URL, once per URL in this page. Null when it does not load or is grey. */
export function guessIconTint(url: string): Promise<RoomTint> {
  let known = guessed.get(url);
  if (!known) {
    known = loadedTint(url).catch(() => null);
    guessed.set(url, known);
  }
  return known;
}

/** A room with no icon: the color of the marble its title draws (Avatar's fallback), its background counting most. */
export function marbleTint(title: string): RoomTint {
  const m = marble(title);
  return nearestTintOfColors([
    { hex: m.background, weight: 3 },
    { hex: m.first, weight: 2 },
    { hex: m.second, weight: 1 },
  ]);
}

/** The color the room shows: the member's pick, else the icon's stored color; null when the page must guess. */
export const storedRoomTint = (
  tint: string | null | undefined,
  iconTint: string | null | undefined,
): RoomTint => knownTint(tint) ?? knownTint(iconTint);

/** The color a room shows, as it is known: the member's pick or the icon's stored one at once, else the one the page
 *  works out from the icon, or from the marble of a room with no icon. `guess.icon`: the icon's URL. No `guess`: only
 *  the known one. */
export function shownRoomTint(
  known: RoomTint,
  title: string,
  guess: { icon: string | null } | undefined,
): Readable<RoomTint> {
  if (known || !guess) return readable(known);
  const url = guess.icon;
  if (!url) return readable(marbleTint(title));
  return readable<RoomTint>(null, (set) => {
    let live = true;
    void guessIconTint(url).then((tint) => {
      if (live) set(tint);
    });
    return () => (live = false);
  });
}
