import type { BriefSummary } from "./summary.svelte";

/** "Dispensar N paradas…" (C): a list to review, every row checked; uncheck what stays. */
export class Sweep {
  open = $state(false);
  picked = $state.raw<readonly string[]>([]);
  #summary: BriefSummary;
  constructor(summary: BriefSummary) {
    this.#summary = summary;
  }
  show = () => {
    this.picked = this.#summary.sweep.map((s) => s.key);
    this.open = true;
  };
  hide = () => {
    this.open = false;
  };
  pick(key: string, on: boolean) {
    this.picked = on
      ? [...this.picked, key]
      : this.picked.filter((k) => k !== key);
  }
  confirm = () => {
    this.open = false;
    this.#summary.dismissAll(this.picked);
  };
}
