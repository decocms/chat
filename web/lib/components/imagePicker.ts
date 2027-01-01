/** The corners of the picture (ImagePicker): a person is a circle, a room is a square. */
export const pictureRound = (shape: "circle" | "square" = "circle") =>
  shape === "circle" ? "rounded-full" : "rounded-[30%]";

/** True while the drag over the picture has an image file. */
export const carriesImage = (event: DragEvent) =>
  [...(event.dataTransfer?.items ?? [])].some(
    (item) => item.kind === "file" && item.type.startsWith("image/"),
  );

/** The first image of a drop. */
export const droppedImage = (event: DragEvent) =>
  [...(event.dataTransfer?.files ?? [])].find((file) =>
    file.type.startsWith("image/"),
  );
