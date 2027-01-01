import { untrack } from "svelte";
import { previewImage } from "../../../../shared/composition";
import type { PendingAttachment } from "../model";

type Preview = { id: number; file: File; url: string };
type Given = {
  readonly roomId: string;
  readonly attachments: readonly PendingAttachment[];
};
/** The picture of each image in the draft: the room's own once it is there, else the one on this device. */
export class FilePreviews {
  #given: Given;
  #local: readonly Preview[] = [];
  constructor(given: Given) {
    this.#given = given;
    $effect(() => {
      const { attachments } = given;
      untrack(() => this.#keep(attachments));
    });
    $effect(() => () => this.#keep([]));
  }
  #keep(items: readonly PendingAttachment[]) {
    const has = ({ id, file }: Preview) =>
      items.some((item) => item.id === id && item.file === file);
    for (const preview of this.#local)
      if (!has(preview)) URL.revokeObjectURL(preview.url);
    this.#local = this.#local.filter(has);
  }
  of = (item: PendingAttachment) => {
    if (!previewImage(item.type)) return undefined;
    if (item.meta)
      return `/api/books/${encodeURIComponent(this.#given.roomId)}/files/${encodeURIComponent(item.meta.id)}`;
    return item.file && this.#own(item.id, item.file);
  };
  #own(id: number, file: File) {
    const previous = this.#local.find((one) => one.id === id);
    if (previous?.file === file) return previous.url;
    if (previous) URL.revokeObjectURL(previous.url);
    const url = URL.createObjectURL(file);
    this.#local = [
      ...this.#local.filter((other) => other !== previous),
      { id, file, url },
    ];
    return url;
  }
}
