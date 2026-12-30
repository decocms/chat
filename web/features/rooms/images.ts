import { tintDot, tintInk } from "../app-navigation/tints";
import type { IconIdea } from "./iconIdeas";
/** Image processing only: preserve the original icon's aspect ratio on transparent PNG. */
export async function roomIconPng(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(Error("image unavailable"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) throw Error("image unavailable");
    const scale = Math.min(128 / image.naturalWidth, 128 / image.naturalHeight),
      width = image.naturalWidth * scale,
      height = image.naturalHeight * scale;
    context.drawImage(
      image,
      (128 - width) / 2,
      (128 - height) / 2,
      width,
      height,
    );
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("image unavailable"))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The color of a design-system class (`bg-room-tint-blue`, `text-room-tint-foreground`) as the browser computes it: a canvas
 *  needs the color itself, and the theme tokens stay the one source. */
function tokenColor(classes: string, property: "backgroundColor" | "color") {
  const probe = document.createElement("span");
  probe.classList.add(...classes.split(" "), "hidden");
  document.body.append(probe);
  try {
    return getComputedStyle(probe)[property];
  } finally {
    probe.remove();
  }
}

/** An idea of "Ícone da sala" (iconIdeas.ts) as a 256 px PNG: its emoji or initials on its room color, as the tile
 *  in the dialog draws it. The same upload as a picked image (POST /api/books/:id/icon). */
export async function ideaPng(idea: IconIdea): Promise<Blob> {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw Error("image unavailable");
  context.fillStyle = tokenColor(tintDot(idea.tint), "backgroundColor");
  context.fillRect(0, 0, size, size);
  const font = getComputedStyle(document.body).fontFamily;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = tokenColor(tintInk(idea.tint), "color");
  context.font =
    idea.kind === "emoji"
      ? `${Math.round(size * 0.56)}px ${font}`
      : `600 ${Math.round(size * (idea.text.length > 1 ? 0.42 : 0.52))}px ${font}`;
  context.fillText(idea.text, size / 2, size * 0.54);
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("image unavailable"))),
      "image/png",
    ),
  );
}
