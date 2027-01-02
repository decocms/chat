import type { ComposerProps } from "../composer/types";
import { draftOf, unsentText } from "./model";
import type { PhonePlace } from "./place.svelte";

type RowWordsProps = {
  composer: ComposerProps | null;
  writes: boolean;
  recording: boolean;
  waits: boolean;
};

/** The second line of the bar, with what you left unsent in the thread that the composer writes to. */
export class RowWords {
  #props: RowWordsProps;
  #at: PhonePlace;
  #draft = $derived.by(() => {
    const { composer } = this.#props;
    return composer ? draftOf(composer) : undefined;
  });
  unsent = $derived.by(() => {
    const { recording, writes } = this.#props;
    return writes ? unsentText(this.#draft?.current, recording) : null;
  });
  constructor(props: RowWordsProps, at: PhonePlace) {
    this.#props = props;
    this.#at = at;
  }
  /** The field of a conversation shows the draft by itself, and over the threads list the line names its filter. */
  get line() {
    const { waits } = this.#props,
      { here } = this.#at;
    return here === "chat"
      ? this.#at.topLine(waits)
      : this.#at.barLine(
          waits,
          here === "threads" ? null : this.unsent,
          this.#draft?.current,
        );
  }
}
