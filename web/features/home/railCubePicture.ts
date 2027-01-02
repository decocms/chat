// The rail's cube at rest, as it was drawn last on this device (localStorage "vb_rail_cube:light" and ":dark"): its
// size, then its pixels. Pixels and not a PNG, because a canvas shows them in the same tick, with no image to load.
const key = (dark: boolean) => `vb_rail_cube:${dark ? "dark" : "light"}`;

/** Puts the kept picture on the first tile of the strip; false when there is none of this size. */
export function showKeptCube(
  strip: HTMLCanvasElement,
  size: number,
  frames: number,
  dark: boolean,
): boolean {
  try {
    const [kept, pixels] = (localStorage.getItem(key(dark)) ?? "").split(" ");
    if (Number(kept) !== size || !pixels) return false;
    const bytes = Uint8ClampedArray.from(atob(pixels), (one) =>
      one.charCodeAt(0),
    );
    const context = strip.getContext("2d");
    if (!context || bytes.length !== size * size * 4) return false;
    strip.width = size * frames;
    strip.height = size;
    context.putImageData(new ImageData(bytes, size, size), 0, 0);
    return true;
  } catch {
    // No storage, or a value that is not ours.
    return false;
  }
}

/** Keeps the first tile of the strip for the next start. */
export function keepCube(
  strip: HTMLCanvasElement,
  size: number,
  dark: boolean,
) {
  try {
    // A copy: reading the strip itself could take it off the GPU.
    const copy = document.createElement("canvas");
    copy.width = copy.height = size;
    const context = copy.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(strip, 0, 0, size, size, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    const alpha = (x: number, y: number) => data[(y * size + x) * 4 + 3];
    const middle = size >> 1,
      end = size - 1;
    // Only a cube: an empty tile, or the noise that a private mode gives in place of the pixels, is not kept.
    if (
      alpha(middle, middle) !== 255 ||
      alpha(0, 0) ||
      alpha(end, 0) ||
      alpha(0, end) ||
      alpha(end, end)
    )
      return;
    let text = "";
    for (const byte of data) text += String.fromCharCode(byte);
    const value = `${size} ${btoa(text)}`;
    if (localStorage.getItem(key(dark)) !== value)
      localStorage.setItem(key(dark), value);
  } catch {
    // Without it the next start draws the cube at once.
  }
}
