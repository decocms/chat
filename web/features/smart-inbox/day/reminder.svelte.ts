import type { BriefRow } from "../brief";
import type { BriefSource } from "./source.svelte";
import type { BriefSummary } from "./summary.svelte";

/** "Lembrar": your short line in a stuck thread, after your confirm. */
export class Reminder {
  /** The row that asks you to confirm. */
  asking = $state<string | null>(null);
  sending = $state(false);
  #source: BriefSource;
  #summary: BriefSummary;
  constructor(source: BriefSource, summary: BriefSummary) {
    this.#source = source;
    this.#summary = summary;
  }
  ask(key: string) {
    this.#summary.error = null;
    this.asking = key;
  }
  cancel = () => {
    this.asking = null;
  };
  async send(row: BriefRow, text: string) {
    if (row.group !== "stuck" || !row.who || this.sending) return;
    const { port, t } = this.#source;
    const summary = this.#summary;
    this.sending = true;
    summary.error = null;
    const ok = await port.remind(row, text).catch(() => false);
    this.sending = false;
    this.asking = null;
    if (ok)
      summary.settle(summary.receipt(row, "reminded", { who: row.who.name }));
    else summary.error = t("Não deu para enviar.");
  }
}
