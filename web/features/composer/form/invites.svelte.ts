import { SvelteMap } from "svelte/reactivity";
import { mentionInvitesIn } from "../model";
import type { ComposerProps } from "../types";

/** The people picked with "Convidar" in this draft (@handle → email): the send brings the ones still named in. */
export class DraftInvites {
  #picked = new SvelteMap<string, string>();
  add(handle: string, email: string) {
    this.#picked.set(handle, email);
  }
  has(handle: string) {
    return this.#picked.has(handle.toLowerCase());
  }
  /** The emails that `text` still names. */
  namedIn(text: string, room: ComposerProps["room"]) {
    return mentionInvitesIn(text, this.#picked, room);
  }
  clear() {
    this.#picked.clear();
  }
}
