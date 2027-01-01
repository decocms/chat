import { untrack } from "svelte";
import type { FormField } from "./field.svelte";
import type { FormGate } from "./gate.svelte";
import { pastedFiles, pasteIsOurs } from "./paste";

type Given = {
  readonly field: FormField;
  readonly gate: FormGate;
  /** Files for the draft. */
  add(files: readonly File[]): void;
};
/** Paste and file drop work anywhere in the room. The Studio layout (#45) has no <main> around the room, so
 *  closest("main") alone left paste and drop dead (a room the Home's list opens is a room layout too); any other host
 *  keeps at least the composer. */
const zoneOf = (root: HTMLElement | null) =>
  root?.closest<HTMLElement>("[data-room-layout]") ??
  root?.closest("main") ??
  root;
export class RoomDrop {
  /** A file is over the room. */
  over = $state(false);
  #given: Given;
  #zone: HTMLElement | null = null;
  constructor(given: Given) {
    this.#given = given;
    $effect(() => untrack(() => this.#listen()));
  }
  #listen() {
    const zone = (this.#zone = zoneOf(this.#given.gate.root)),
      off = new AbortController(),
      { signal } = off;
    document.addEventListener("paste", this.#paste, { signal });
    zone?.addEventListener("dragover", this.#drag, { signal });
    zone?.addEventListener("dragleave", this.#leave, { signal });
    zone?.addEventListener("drop", this.#drop, { signal });
    return () => off.abort();
  }
  #paste = (event: ClipboardEvent) => {
    const { add, field, gate } = this.#given;
    if (!gate.takes || !pasteIsOurs(event, field.textarea, this.#zone)) return;
    const files = pastedFiles(event);
    if (!files.length) return;
    event.preventDefault();
    add(files);
  };
  #drag = (event: DragEvent) => {
    if (!this.#given.gate.takes || !event.dataTransfer?.types.includes("Files"))
      return;
    event.preventDefault();
    this.over = true;
  };
  #leave = ({ relatedTarget }: DragEvent) => {
    if (
      !(relatedTarget instanceof Node) ||
      !this.#zone?.contains(relatedTarget)
    )
      this.over = false;
  };
  #drop = (event: DragEvent) => {
    if (!this.#given.gate.takes) return;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length) {
      event.preventDefault();
      this.#given.add(files);
    }
    this.over = false;
  };
}
