/** A square picture of `size` px: `cover` crops the center, `contain` fits it whole (a PNG keeps the empty sides
 *  transparent). Caller owns permission to upload after every await. */
async function squareImage(
  file: File,
  current: () => boolean,
  { size, fit, type }: { size: number; fit: "cover" | "contain"; type: string },
): Promise<Blob> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error("unsupported-image");
  const image = await createImageBitmap(file);
  try {
    if (!current()) throw Error("cancelled");
    const side = (fit === "cover" ? Math.min : Math.max)(
      image.width,
      image.height,
    );
    if (!side) throw Error("invalid-image");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw Error("invalid-image");
    const scale = size / side,
      width = image.width * scale,
      height = image.height * scale;
    context.drawImage(
      image,
      (size - width) / 2,
      (size - height) / 2,
      width,
      height,
    );
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(Error("invalid-image"))),
        type,
        0.86,
      ),
    );
    if (!current()) throw Error("cancelled");
    return blob;
  } finally {
    image.close();
  }
}

/** Center-crop to the existing 256px JPEG avatar contract. */
export const avatarImage = (file: File, current: () => boolean) =>
  squareImage(file, current, { size: 256, fit: "cover", type: "image/jpeg" });

/** A custom emoji (src/customEmoji.ts): the whole picture in 128 px, a PNG with transparent sides. */
export const emojiImage = (file: File, current: () => boolean) =>
  squareImage(file, current, { size: 128, fit: "contain", type: "image/png" });
