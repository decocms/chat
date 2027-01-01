import { openPlace, type OpenPlace } from "../threadInbox";
import { arranged, inHeldOrder, placesOf, type ListRead } from "./arrange";

/** The list's lines, threads and conversations in one order. */
export class InboxLines {
  #read: () => ListRead;
  /** The keys in the order drawn last: `holding` keeps it. */
  #held: ReadonlyMap<string, number> = placesOf([]);
  /** The row open beside the list keeps its place until another opens (openPlace): a new message moves it as you read
   *  it. */
  #opened: OpenPlace = null;
  all = $derived.by(() => this.#arrange(this.#read()));
  constructor(read: () => ListRead) {
    this.#read = read;
  }
  #arrange(read: ListRead) {
    this.#opened = openPlace(this.#opened, read.selected, this.#held);
    const sorted = arranged(read, this.#opened);
    const out = read.holding ? inHeldOrder(sorted, this.#held) : sorted;
    this.#held = placesOf(out);
    return out;
  }
}
