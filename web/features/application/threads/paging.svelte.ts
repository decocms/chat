import type { ListFilter } from "../../list-pills/model";
import { createPageSearch } from "../pageSearch";

type Read = {
  filter: ListFilter;
  /** How many rows the list draws. */
  count: number;
  /** More rows wait on the server. */
  more: boolean;
  /** The next page is on its way, or the last one failed: no page can be asked for now. */
  paging: boolean;
  failed: boolean;
  /** A refresh is on its way: the page comes right after it. */
  holding: boolean;
  onmore: ((long?: boolean) => void) | undefined;
};

/** The next pages under a pill, and when they stop (pageSearch.ts). */
export class Paging {
  #search = createPageSearch();
  #stopped = $state<ListFilter | null>(null);
  #read: () => Read;
  constructor(read: () => Read) {
    this.#read = read;
  }
  /** The list stopped: "Mostrar mais" goes on. */
  get paused() {
    return this.#stopped === this.#read().filter;
  }
  get paging() {
    return this.#read().paging;
  }
  get failed() {
    return this.#read().failed;
  }
  /** The list has a foot: more to read, or a page that failed. */
  get shown() {
    const { more, failed, onmore } = this.#read();
    return failed || (more && !!onmore);
  }
  /** With no row drawn, the foot says why. */
  get speaks() {
    return this.shown && (this.failed || !this.paused);
  }
  /** A change of it makes the foot look again if it is in view. */
  get again() {
    const { paging, holding, filter } = this.#read();
    return `${paging}/${holding}/${filter}`;
  }
  next = () => {
    const { paging, failed, holding, count, filter, onmore } = this.#read();
    if (paging || failed || holding) return;
    const ask = this.#search.next(count, filter);
    if (ask === "stop") this.#stopped = filter;
    else onmore?.(ask === "long");
  };
  goOn = () => {
    this.#stopped = null;
    this.#search.goOn();
    const { holding, onmore } = this.#read();
    if (holding) onmore?.(true);
    else this.next();
  };
}
