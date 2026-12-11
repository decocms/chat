import { AVATAR_MAX } from "../../../shared/avatar";

/** Center-crop to the existing 256px JPEG avatar contract. Caller owns permission to upload after every await. */
export async function avatarImage(
  file: File,
  current: () => boolean,
): Promise<Blob> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error("unsupported-image");
  const image = await createImageBitmap(file);
  try {
    if (!current()) throw Error("cancelled");
    const size = Math.min(image.width, image.height);
    if (!size) throw Error("invalid-image");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw Error("invalid-image");
    context.drawImage(
      image,
      (image.width - size) / 2,
      (image.height - size) / 2,
      size,
      size,
      0,
      0,
      256,
      256,
    );
    // Lower the quality until it fits AVATAR_MAX (a 256px JPEG at 0.3 is far under it).
    let blob: Blob | null = null;
    for (const quality of [0.86, 0.7, 0.5, 0.3]) {
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (!blob) throw Error("invalid-image");
      if (blob.size <= AVATAR_MAX) break;
    }
    if (!current()) throw Error("cancelled");
    return blob!;
  } finally {
    image.close();
  }
}

/** A picture for a webhook, bot or agent: a file over AVATAR_MAX is cropped and re-encoded to fit; any other file (or one
 *  that cannot be decoded) goes back unchanged, for the caller's own check to refuse. */
export async function fitAvatar(file: File): Promise<File> {
  if (file.size <= AVATAR_MAX) return file;
  try {
    const blob = await avatarImage(file, () => true);
    return new File([blob], "avatar.jpg", { type: blob.type });
  } catch {
    return file;
  }
}
