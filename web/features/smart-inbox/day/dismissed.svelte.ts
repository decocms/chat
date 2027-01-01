import type { BriefDismissed } from "../../../../shared/inboxBrief";
import { dismissedList } from "../brief";
import type { BriefSource } from "./source.svelte";
import type { BriefSummary } from "./summary.svelte";

/** "N dispensadas · ver": what you dismissed privately today. "Trazer de volta" ends the dismissal ("voltou"). */
export class Dismissed {
  /** You opened the list. */
  #open = $state(false);
  /** The rows on their way back. */
  bringing = $state.raw<readonly string[]>([]);
  #source: BriefSource;
  #summary: BriefSummary;
  rows = $derived.by(() =>
    dismissedList(this.#source.brief, this.#summary.local),
  );
  constructor(source: BriefSource, summary: BriefSummary) {
    this.#source = source;
    this.#summary = summary;
  }
  /** There is something to bring back here. */
  get any() {
    return !!this.rows.length && !!this.#source.port.undismiss;
  }
  get shown() {
    return this.any && this.#open;
  }
  /** "N dispensadas · ver" is there. */
  get offered() {
    return this.any && !this.#open;
  }
  show = () => {
    this.#open = true;
  };
  hide = () => {
    this.#open = false;
  };
  async bringBack(row: BriefDismissed) {
    const { port, t } = this.#source;
    const summary = this.#summary;
    if (!port.undismiss || this.bringing.includes(row.key)) return;
    summary.error = null;
    this.bringing = [...this.bringing, row.key];
    const ok = await port.undismiss(row, "list").catch(() => false);
    this.bringing = this.bringing.filter((k) => k !== row.key);
    if (!ok) {
      summary.error = t("Não deu para trazer de volta.");
      return;
    }
    summary.local.restored = [...(summary.local.restored ?? []), row.key];
    // Back in the summary at once (its receipt goes); the summary built again draws it with "voltou".
    if (summary.local.gone.includes(row.key)) summary.reopen(row.key);
    if (!this.rows.length) this.#open = false;
    void this.#source.port.refresh?.();
  }
}
